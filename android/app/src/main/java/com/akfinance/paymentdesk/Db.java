package com.akfinance.paymentdesk;

import android.content.Context;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

public class Db extends SQLiteOpenHelper {
    private static Db instance;

    public static synchronized Db get(Context c) {
        if (instance == null) {
            instance = new Db(c.getApplicationContext());
        }
        return instance;
    }

    Db(Context c) {
        super(c, "ejeta.db", null, 5);
    }

    @Override
    public void onConfigure(SQLiteDatabase db) {
        super.onConfigure(db);
        try {
            db.enableWriteAheadLogging();
        } catch (Exception ignored) {}
    }

    @Override
    public void onCreate(SQLiteDatabase d) {
        d.execSQL("CREATE TABLE sms(id INTEGER PRIMARY KEY AUTOINCREMENT, sender TEXT, body TEXT, ts INTEGER, status TEXT, tries INTEGER DEFAULT 0, err TEXT, code INTEGER DEFAULT 0, amount_santim INTEGER, next_retry_at INTEGER DEFAULT 0, auth_error INTEGER DEFAULT 0)");
        d.execSQL("CREATE INDEX IF NOT EXISTS idx_sms_status ON sms(status)");
        d.execSQL("CREATE INDEX IF NOT EXISTS idx_sms_ts ON sms(ts DESC)");
        d.execSQL("CREATE TABLE withdrawals(id INTEGER PRIMARY KEY AUTOINCREMENT, amount REAL, ts INTEGER, note TEXT, amount_santim INTEGER)");
        d.execSQL("CREATE TABLE IF NOT EXISTS opening_balances(bank TEXT PRIMARY KEY, amount REAL, updated_at INTEGER, amount_santim INTEGER)");
        d.execSQL("CREATE TABLE IF NOT EXISTS sms_overrides(sms_id INTEGER PRIMARY KEY, counterparty TEXT, direction TEXT, note TEXT, is_hidden INTEGER DEFAULT 0, tag TEXT, updated_at INTEGER)");
        d.execSQL("CREATE TABLE IF NOT EXISTS sender_bank_map(sender TEXT PRIMARY KEY, bank_name TEXT)");
        d.execSQL("CREATE TABLE IF NOT EXISTS counterparty_tags(counterparty TEXT PRIMARY KEY, tag TEXT, updated_at INTEGER)");
        d.execSQL("CREATE TABLE IF NOT EXISTS server_result(sms_id INTEGER PRIMARY KEY, http_code INTEGER, status TEXT, ref TEXT, reason TEXT, raw TEXT, at INTEGER)");
    }

    @Override
    public void onUpgrade(SQLiteDatabase d, int oldVersion, int newVersion) {
        if (oldVersion < 2) {
            d.execSQL("CREATE TABLE IF NOT EXISTS opening_balances(bank TEXT PRIMARY KEY, amount REAL, updated_at INTEGER)");
            d.execSQL("CREATE TABLE IF NOT EXISTS sms_overrides(sms_id INTEGER PRIMARY KEY, counterparty TEXT, direction TEXT, note TEXT, is_hidden INTEGER DEFAULT 0, tag TEXT, updated_at INTEGER)");
            d.execSQL("CREATE TABLE IF NOT EXISTS sender_bank_map(sender TEXT PRIMARY KEY, bank_name TEXT)");
        }
        if (oldVersion < 3) {
            try {
                d.execSQL("ALTER TABLE sms_overrides ADD COLUMN tag TEXT");
            } catch (Exception ignored) {}
            d.execSQL("CREATE TABLE IF NOT EXISTS counterparty_tags(counterparty TEXT PRIMARY KEY, tag TEXT, updated_at INTEGER)");
        }
        if (oldVersion < 4) {
            d.execSQL("CREATE TABLE IF NOT EXISTS server_result(sms_id INTEGER PRIMARY KEY, http_code INTEGER, status TEXT, ref TEXT, reason TEXT, raw TEXT, at INTEGER)");
            try {
                d.execSQL("ALTER TABLE sms ADD COLUMN amount_santim INTEGER");
            } catch (Exception ignored) {}
            try {
                d.execSQL("ALTER TABLE withdrawals ADD COLUMN amount_santim INTEGER");
            } catch (Exception ignored) {}
            try {
                d.execSQL("ALTER TABLE opening_balances ADD COLUMN amount_santim INTEGER");
            } catch (Exception ignored) {}
        }
        if (oldVersion < 5) {
            try {
                d.execSQL("ALTER TABLE sms ADD COLUMN next_retry_at INTEGER DEFAULT 0");
            } catch (Exception ignored) {}
            try {
                d.execSQL("ALTER TABLE sms ADD COLUMN auth_error INTEGER DEFAULT 0");
            } catch (Exception ignored) {}
            try {
                d.execSQL("CREATE INDEX IF NOT EXISTS idx_sms_status ON sms(status)");
                d.execSQL("CREATE INDEX IF NOT EXISTS idx_sms_ts ON sms(ts DESC)");
            } catch (Exception ignored) {}
        }
    }
}
