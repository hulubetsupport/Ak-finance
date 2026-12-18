package com.akfinance.paymentdesk;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

public class Sync {
    private static final Object LOCK = new Object();
    private static final String DEFAULT_SERVER_URL = "https://verifiy-server.app.aletcloud.com/webhook/sms";

    public static SharedPreferences p(Context c) {
        return c.getSharedPreferences("ejeta", Context.MODE_PRIVATE);
    }

    public static boolean isServer(Context c) {
        return "server".equalsIgnoreCase(p(c).getString("mode", "server"));
    }

    public static boolean senderOk(Context c, String s) {
        if (s == null) return false;
        String cleanS = s.trim();
        if (cleanS.isEmpty()) return false;
        String normS = cleanS.toLowerCase().replaceAll("[^a-z0-9]", "");
        String raw = p(c).getString(
            "senders",
            "CBE,127,Telebirr,CBEBirr,eBirr,EBIRR-KAAFI,EBIRR-COOPay,M-PESA,MPESA,AwashBank,Dashen,BOA"
        );
        for (String allowed : raw.split(",")) {
            String a = allowed.trim();
            if (a.isEmpty()) continue;
            if (cleanS.equalsIgnoreCase(a)) {
                return true;
            }
            String normA = a.toLowerCase().replaceAll("[^a-z0-9]", "");
            if (normA.length() >= 4 && (normS.equals(normA) || normS.startsWith(normA))) {
                return true;
            }
        }
        return normS.startsWith("cbebirr") || normS.startsWith("ebirr") || normS.startsWith("mpesa");
    }

    public static long saveAndReturnId(Context c, String sender, String body, long ts, String status) {
        SQLiteDatabase db = Db.get(c).getWritableDatabase();
        Cursor q = db.rawQuery("SELECT id FROM sms WHERE sender=? AND body=? AND ts=?",
                new String[]{sender, body, String.valueOf(ts)});
        boolean exists = q.moveToFirst();
        q.close();
        if (exists) return -1L;

        ContentValues v = new ContentValues();
        v.put("sender", sender);
        v.put("body", body);
        v.put("ts", ts);
        v.put("status", status);
        long insertedId = db.insert("sms", null, v);
        p(c).edit().putLong("lastSmsAt", ts).putString("lastSmsSender", sender).apply();
        return insertedId;
    }

    public static boolean save(Context c, String sender, String body, long ts, String status) {
        return saveAndReturnId(c, sender, body, ts, status) > 0L;
    }

    public static int pending(Context c) {
        Cursor q = Db.get(c).getReadableDatabase().rawQuery("SELECT COUNT(*) FROM sms WHERE status IN ('pending','failed')", null);
        q.moveToFirst();
        int n = q.getInt(0);
        q.close();
        return n;
    }

    public static String enc(String s) throws Exception {
        return URLEncoder.encode(s != null ? s : "", "UTF-8");
    }

    public static class SendResult {
        public final int code;
        public final String body;
        public SendResult(int code, String body) {
            this.code = code;
            this.body = body != null ? body : "";
        }
    }

    public static String resolveWebhookUrl(String rawUrl) {
        String clean = rawUrl != null ? rawUrl.trim() : "";
        if (clean.isEmpty()) return "";
        int qIdx = clean.indexOf('?');
        if (qIdx >= 0) clean = clean.substring(0, qIdx);
        int hIdx = clean.indexOf('#');
        if (hIdx >= 0) clean = clean.substring(0, hIdx);
        clean = clean.replaceAll("/+$", "");
        clean = clean.replaceAll("(?i)/(webhook/sms|api/recent|api/check|api/verify)$", "");
        clean = clean.replaceAll("/+$", "");
        return clean + "/webhook/sms";
    }

    public static SendResult send(SharedPreferences sp, String sender, String body) throws Exception {
        String rawUrl = sp.getString("url", "").trim();
        if (rawUrl.isEmpty()) rawUrl = DEFAULT_SERVER_URL;
        String url = resolveWebhookUrl(rawUrl);
        if (url.isEmpty()) throw new IllegalStateException("Server URL not configured");
        String qs = "token=" + enc(sp.getString("token", "").trim()) + "&sender=" + enc(sender) + "&message=" + enc(body);
        HttpURLConnection h = (HttpURLConnection) new URL(url + (url.contains("?") ? "&" : "?") + qs).openConnection();
        h.setRequestMethod("GET");
        h.setConnectTimeout(8000);
        h.setReadTimeout(12000);
        int code = h.getResponseCode();
        String respBody = "";
        try {
            InputStream is = (code >= 200 && code < 400) ? h.getInputStream() : h.getErrorStream();
            if (is != null) {
                byte[] buf = new byte[2048];
                int len = is.read(buf);
                if (len > 0) {
                    respBody = new String(buf, 0, len, "UTF-8");
                }
                is.close();
            }
        } catch (Exception ignored) {}
        h.disconnect();
        return new SendResult(code, respBody);
    }

    /** Sends all due unsent SMS in bounded batches. Returns how many remain pending/failed. */
    public static int run(Context c) {
        synchronized (LOCK) {
            SharedPreferences sp = p(c);
            String configuredUrl = sp.getString("url", "").trim();
            String configuredToken = sp.getString("token", "").trim();
            if (!isServer(c) || (configuredUrl.isEmpty() && configuredToken.isEmpty())) return pending(c);
            SQLiteDatabase db = Db.get(c).getWritableDatabase();
            long now = System.currentTimeMillis();
            Cursor q = db.rawQuery(
                "SELECT id,sender,body,tries FROM sms WHERE status IN ('pending','failed') AND IFNULL(auth_error,0)=0 AND (IFNULL(next_retry_at,0)=0 OR next_retry_at<=?) ORDER BY id LIMIT 15",
                new String[]{String.valueOf(now)}
            );
            List<Object[]> rows = new ArrayList<>();
            while (q.moveToNext()) {
                rows.add(new Object[]{q.getLong(0), q.getString(1), q.getString(2), q.getInt(3)});
            }
            q.close();

            int okCount = 0;
            int consecutiveNetErr = 0;
            for (Object[] r : rows) {
                String st = "failed";
                String err = null;
                int code = 0;
                int prevTries = (Integer) r[3];
                String respBody = "";
                String status = "Unknown";
                String ref = "";
                String reason = "";
                boolean isAuthError = false;
                long nextRetryAt = 0L;
                try {
                    SendResult res = send(sp, (String) r[1], (String) r[2]);
                    code = res.code;
                    respBody = res.body;
                    consecutiveNetErr = 0;
                    if (!respBody.isEmpty()) {
                        try {
                            JSONObject j = new JSONObject(respBody);
                            if (j.has("status")) status = j.getString("status");
                            if (j.has("ref") && !j.isNull("ref")) ref = j.getString("ref");
                            if (j.has("reason") && !j.isNull("reason")) reason = j.getString("reason");
                        } catch (Exception ignored) {
                            status = "Unknown";
                        }
                    }
                    boolean isAcceptedWebhookStatus = "Saved".equalsIgnoreCase(status)
                            || "Duplicate".equalsIgnoreCase(status)
                            || "Ignored".equalsIgnoreCase(status);
                    if (code >= 200 && code < 300 && isAcceptedWebhookStatus) {
                        st = "sent";
                        okCount++;
                    } else if (code == 401) {
                        err = "Wrong token (HTTP 401)";
                        isAuthError = true;
                    } else if (code >= 200 && code < 300) {
                        err = "Unexpected webhook reply (" + status + ") instead of Saved/Duplicate/Ignored";
                        long delayMs = Math.min(300_000L, 15_000L * (1L << Math.min(5, Math.max(0, prevTries))));
                        nextRetryAt = System.currentTimeMillis() + delayMs;
                    } else {
                        err = "HTTP " + code;
                        long delayMs = Math.min(300_000L, 15_000L * (1L << Math.min(5, Math.max(0, prevTries))));
                        nextRetryAt = System.currentTimeMillis() + delayMs;
                    }
                } catch (Exception e) {
                    err = String.valueOf(e.getMessage());
                    consecutiveNetErr++;
                    long delayMs = Math.min(300_000L, 15_000L * (1L << Math.min(5, Math.max(0, prevTries))));
                    nextRetryAt = System.currentTimeMillis() + delayMs;
                }
                db.execSQL(
                    "UPDATE sms SET status=?, tries=tries+1, err=?, code=?, next_retry_at=?, auth_error=? WHERE id=?",
                    new Object[]{st, err, code, nextRetryAt, isAuthError ? 1 : 0, r[0]}
                );
                sp.edit().putInt("lastCode", code).putLong("lastCodeAt", System.currentTimeMillis()).apply();

                try {
                    db.execSQL("INSERT OR REPLACE INTO server_result (sms_id, http_code, status, ref, reason, raw, at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                            new Object[]{r[0], code, status, ref, reason, respBody, System.currentTimeMillis()});
                } catch (Exception ignored) {}

                if (isAuthError || consecutiveNetErr >= 2) {
                    break;
                }
            }
            if (okCount > 0) {
                sp.edit().putLong("lastSyncOkAt", System.currentTimeMillis()).putInt("lastSyncOkCount", okCount).apply();
            }
            return pending(c);
        }
    }

    public static void schedule(Context c) {
        int s = Math.max(5, p(c).getInt("interval", 15));
        JobInfo j = new JobInfo.Builder(1, new ComponentName(c, SyncJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setMinimumLatency(s * 1000L)
                .setPersisted(true)
                .build();
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js != null) {
            js.schedule(j);
        }
    }
}
