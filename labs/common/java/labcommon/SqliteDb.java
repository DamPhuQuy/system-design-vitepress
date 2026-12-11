package labcommon;

import java.lang.foreign.*;
import java.lang.invoke.MethodHandle;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

public final class SqliteDb implements AutoCloseable {
    public static final int SQLITE_OK = 0;
    public static final int SQLITE_ROW = 100;
    public static final int SQLITE_DONE = 101;
    public static final int SQLITE_INTEGER = 1;
    public static final int SQLITE_FLOAT = 2;
    public static final int SQLITE_TEXT = 3;
    public static final int SQLITE_NULL = 5;
    public static final int SQLITE_OPEN_READONLY = 0x01;
    public static final int SQLITE_OPEN_READWRITE = 0x02;
    public static final int SQLITE_OPEN_CREATE = 0x04;
    public static final int SQLITE_OPEN_URI = 0x40;

    private static final Arena LIB_ARENA = Arena.ofAuto();
    private static final SymbolLookup LIB = SymbolLookup.libraryLookup("libsqlite3.so", LIB_ARENA);
    private static final Linker LINKER = Linker.nativeLinker();
    private static final MemorySegment SQLITE_TRANSIENT = MemorySegment.ofAddress(-1L);

    private static MethodHandle downcall(String name, FunctionDescriptor desc) {
        return LINKER.downcallHandle(LIB.find(name).orElseThrow(() -> new UnsatisfiedLinkError(name)), desc);
    }

    private static final MethodHandle OPEN_V2 = downcall("sqlite3_open_v2",
            FunctionDescriptor.of(ValueLayout.JAVA_INT, ValueLayout.ADDRESS, ValueLayout.ADDRESS, ValueLayout.JAVA_INT, ValueLayout.ADDRESS));
    private static final MethodHandle CLOSE_V2 = downcall("sqlite3_close_v2",
            FunctionDescriptor.of(ValueLayout.JAVA_INT, ValueLayout.ADDRESS));
    private static final MethodHandle BUSY_TIMEOUT = downcall("sqlite3_busy_timeout",
            FunctionDescriptor.of(ValueLayout.JAVA_INT, ValueLayout.ADDRESS, ValueLayout.JAVA_INT));
    private static final MethodHandle ERRMSG = downcall("sqlite3_errmsg",
            FunctionDescriptor.of(ValueLayout.ADDRESS, ValueLayout.ADDRESS));
    private static final MethodHandle FREE = downcall("sqlite3_free",
            FunctionDescriptor.ofVoid(ValueLayout.ADDRESS));
    private static final MethodHandle EXEC = downcall("sqlite3_exec",
            FunctionDescriptor.of(ValueLayout.JAVA_INT, ValueLayout.ADDRESS, ValueLayout.ADDRESS, ValueLayout.ADDRESS, ValueLayout.ADDRESS, ValueLayout.ADDRESS));
    private static final MethodHandle PREPARE_V2 = downcall("sqlite3_prepare_v2",
            FunctionDescriptor.of(ValueLayout.JAVA_INT, ValueLayout.ADDRESS, ValueLayout.ADDRESS, ValueLayout.JAVA_INT, ValueLayout.ADDRESS, ValueLayout.ADDRESS));
    private static final MethodHandle FINALIZE = downcall("sqlite3_finalize",
            FunctionDescriptor.of(ValueLayout.JAVA_INT, ValueLayout.ADDRESS));
    private static final MethodHandle STEP = downcall("sqlite3_step",
            FunctionDescriptor.of(ValueLayout.JAVA_INT, ValueLayout.ADDRESS));
    private static final MethodHandle CHANGES = downcall("sqlite3_changes",
            FunctionDescriptor.of(ValueLayout.JAVA_INT, ValueLayout.ADDRESS));
    private static final MethodHandle COL_COUNT = downcall("sqlite3_column_count",
            FunctionDescriptor.of(ValueLayout.JAVA_INT, ValueLayout.ADDRESS));
    private static final MethodHandle COL_TYPE = downcall("sqlite3_column_type",
            FunctionDescriptor.of(ValueLayout.JAVA_INT, ValueLayout.ADDRESS, ValueLayout.JAVA_INT));
    private static final MethodHandle COL_INT64 = downcall("sqlite3_column_int64",
            FunctionDescriptor.of(ValueLayout.JAVA_LONG, ValueLayout.ADDRESS, ValueLayout.JAVA_INT));
    private static final MethodHandle COL_DOUBLE = downcall("sqlite3_column_double",
            FunctionDescriptor.of(ValueLayout.JAVA_DOUBLE, ValueLayout.ADDRESS, ValueLayout.JAVA_INT));
    private static final MethodHandle COL_TEXT = downcall("sqlite3_column_text",
            FunctionDescriptor.of(ValueLayout.ADDRESS, ValueLayout.ADDRESS, ValueLayout.JAVA_INT));
    private static final MethodHandle COL_BYTES = downcall("sqlite3_column_bytes",
            FunctionDescriptor.of(ValueLayout.JAVA_INT, ValueLayout.ADDRESS, ValueLayout.JAVA_INT));
    private static final MethodHandle BIND_NULL = downcall("sqlite3_bind_null",
            FunctionDescriptor.of(ValueLayout.JAVA_INT, ValueLayout.ADDRESS, ValueLayout.JAVA_INT));
    private static final MethodHandle BIND_INT64 = downcall("sqlite3_bind_int64",
            FunctionDescriptor.of(ValueLayout.JAVA_INT, ValueLayout.ADDRESS, ValueLayout.JAVA_INT, ValueLayout.JAVA_LONG));
    private static final MethodHandle BIND_DOUBLE = downcall("sqlite3_bind_double",
            FunctionDescriptor.of(ValueLayout.JAVA_INT, ValueLayout.ADDRESS, ValueLayout.JAVA_INT, ValueLayout.JAVA_DOUBLE));
    private static final MethodHandle BIND_TEXT = downcall("sqlite3_bind_text",
            FunctionDescriptor.of(ValueLayout.JAVA_INT, ValueLayout.ADDRESS, ValueLayout.JAVA_INT, ValueLayout.ADDRESS, ValueLayout.JAVA_INT, ValueLayout.ADDRESS));
    private static final MethodHandle BACKUP_INIT = downcall("sqlite3_backup_init",
            FunctionDescriptor.of(ValueLayout.ADDRESS, ValueLayout.ADDRESS, ValueLayout.ADDRESS, ValueLayout.ADDRESS, ValueLayout.ADDRESS));
    private static final MethodHandle BACKUP_STEP = downcall("sqlite3_backup_step",
            FunctionDescriptor.of(ValueLayout.JAVA_INT, ValueLayout.ADDRESS, ValueLayout.JAVA_INT));
    private static final MethodHandle BACKUP_FINISH = downcall("sqlite3_backup_finish",
            FunctionDescriptor.of(ValueLayout.JAVA_INT, ValueLayout.ADDRESS));

    public static final class SqlException extends RuntimeException {
        public SqlException(String msg) { super(msg); }
    }

    private MemorySegment db;

    private SqliteDb(MemorySegment db) {
        this.db = db;
    }

    public static SqliteDb open(String path) {
        return openFlags(path, SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_URI);
    }

    public static SqliteDb openReadOnly(String path) {
        return openFlags(path, SQLITE_OPEN_READONLY | SQLITE_OPEN_URI);
    }

    private static SqliteDb openFlags(String path, int flags) {
        try (Arena arena = Arena.ofConfined()) {
            MemorySegment ppDb = arena.allocate(ValueLayout.ADDRESS);
            MemorySegment cPath = arena.allocateFrom(path, StandardCharsets.UTF_8);
            int rc = (int) OPEN_V2.invokeExact(cPath, ppDb, flags, MemorySegment.NULL);
            MemorySegment handle = ppDb.get(ValueLayout.ADDRESS, 0);
            if (rc != SQLITE_OK) {
                String msg = handle.address() != 0 ? readErr(handle) : "sqlite open failed";
                if (handle.address() != 0) {
                    int ignored = (int) CLOSE_V2.invokeExact(handle);
                }
                throw new SqlException(msg);
            }
            int ignored = (int) BUSY_TIMEOUT.invokeExact(handle, 5000);
            return new SqliteDb(handle);
        } catch (SqlException e) {
            throw e;
        } catch (Throwable t) {
            throw new SqlException(t.getMessage());
        }
    }

    private static String readErr(MemorySegment handle) throws Throwable {
        MemorySegment ptr = (MemorySegment) ERRMSG.invokeExact(handle);
        return ptr.reinterpret(1024).getString(0, StandardCharsets.UTF_8);
    }

    public void busyTimeout(int ms) {
        try {
            int ignored = (int) BUSY_TIMEOUT.invokeExact(db, ms);
        } catch (Throwable t) {
            throw new SqlException(t.getMessage());
        }
    }

    public void execScript(String sql) {
        try (Arena arena = Arena.ofConfined()) {
            MemorySegment cSql = arena.allocateFrom(sql, StandardCharsets.UTF_8);
            MemorySegment pErr = arena.allocate(ValueLayout.ADDRESS);
            pErr.set(ValueLayout.ADDRESS, 0, MemorySegment.NULL);
            int rc = (int) EXEC.invokeExact(db, cSql, MemorySegment.NULL, MemorySegment.NULL, pErr);
            if (rc != SQLITE_OK) {
                MemorySegment errPtr = pErr.get(ValueLayout.ADDRESS, 0);
                String msg = errPtr.address() != 0 ? errPtr.reinterpret(1024).getString(0, StandardCharsets.UTF_8) : readErr(db);
                if (errPtr.address() != 0) FREE.invokeExact(errPtr);
                throw new SqlException(msg);
            }
        } catch (SqlException e) {
            throw e;
        } catch (Throwable t) {
            throw new SqlException(t.getMessage());
        }
    }

    private MemorySegment prepare(Arena arena, String sql, Object... args) throws Throwable {
        MemorySegment cSql = arena.allocateFrom(sql, StandardCharsets.UTF_8);
        MemorySegment ppStmt = arena.allocate(ValueLayout.ADDRESS);
        int rc = (int) PREPARE_V2.invokeExact(db, cSql, -1, ppStmt, MemorySegment.NULL);
        if (rc != SQLITE_OK) throw new SqlException(readErr(db));
        MemorySegment stmt = ppStmt.get(ValueLayout.ADDRESS, 0);
        try {
            for (int i = 0; i < args.length; i++) {
                int idx = i + 1;
                Object v = args[i];
                int brc;
                switch (v) {
                    case null -> brc = (int) BIND_NULL.invokeExact(stmt, idx);
                    case Integer iv -> brc = (int) BIND_INT64.invokeExact(stmt, idx, iv.longValue());
                    case Long lv -> brc = (int) BIND_INT64.invokeExact(stmt, idx, lv.longValue());
                    case Boolean bv -> brc = (int) BIND_INT64.invokeExact(stmt, idx, bv ? 1L : 0L);
                    case Double dv -> brc = (int) BIND_DOUBLE.invokeExact(stmt, idx, dv.doubleValue());
                    case String sv -> {
                        byte[] bytes = sv.getBytes(StandardCharsets.UTF_8);
                        MemorySegment buf = arena.allocate(Math.max(1, bytes.length));
                        if (bytes.length > 0) buf.asByteBuffer().put(bytes);
                        brc = (int) BIND_TEXT.invokeExact(stmt, idx, buf, bytes.length, SQLITE_TRANSIENT);
                    }
                    default -> throw new SqlException("Unsupported SQL param: " + v.getClass());
                }
                if (brc != SQLITE_OK) throw new SqlException(readErr(db));
            }
            return stmt;
        } catch (Throwable t) {
            int ignored = (int) FINALIZE.invokeExact(stmt);
            throw t;
        }
    }

    public int exec(String sql, Object... args) {
        try (Arena arena = Arena.ofConfined()) {
            MemorySegment stmt = prepare(arena, sql, args);
            try {
                int rc = (int) STEP.invokeExact(stmt);
                if (rc != SQLITE_DONE && rc != SQLITE_ROW) throw new SqlException(readErr(db));
                return (int) CHANGES.invokeExact(db);
            } finally {
                int ignored = (int) FINALIZE.invokeExact(stmt);
            }
        } catch (SqlException e) {
            throw e;
        } catch (Throwable t) {
            throw new SqlException(t.getMessage());
        }
    }

    public List<Object[]> query(String sql, Object... args) {
        try (Arena arena = Arena.ofConfined()) {
            MemorySegment stmt = prepare(arena, sql, args);
            try {
                int cols = (int) COL_COUNT.invokeExact(stmt);
                List<Object[]> rows = new ArrayList<>();
                while (true) {
                    int rc = (int) STEP.invokeExact(stmt);
                    if (rc == SQLITE_DONE) break;
                    if (rc != SQLITE_ROW) throw new SqlException(readErr(db));
                    Object[] row = new Object[cols];
                    for (int c = 0; c < cols; c++) {
                        int type = (int) COL_TYPE.invokeExact(stmt, c);
                        switch (type) {
                            case SQLITE_NULL -> row[c] = null;
                            case SQLITE_INTEGER -> row[c] = (long) COL_INT64.invokeExact(stmt, c);
                            case SQLITE_FLOAT -> row[c] = (double) COL_DOUBLE.invokeExact(stmt, c);
                            default -> {
                                MemorySegment ptr = (MemorySegment) COL_TEXT.invokeExact(stmt, c);
                                int len = (int) COL_BYTES.invokeExact(stmt, c);
                                if (len == 0 || ptr.address() == 0) {
                                    row[c] = "";
                                } else {
                                    byte[] bytes = ptr.reinterpret(len).toArray(ValueLayout.JAVA_BYTE);
                                    row[c] = new String(bytes, StandardCharsets.UTF_8);
                                }
                            }
                        }
                    }
                    rows.add(row);
                }
                return rows;
            } finally {
                int ignored = (int) FINALIZE.invokeExact(stmt);
            }
        } catch (SqlException e) {
            throw e;
        } catch (Throwable t) {
            throw new SqlException(t.getMessage());
        }
    }

    public Optional<Object[]> queryOne(String sql, Object... args) {
        List<Object[]> rows = query(sql, args);
        return rows.isEmpty() ? Optional.empty() : Optional.of(rows.get(0));
    }

    public void backupTo(SqliteDb dst) {
        try (Arena arena = Arena.ofConfined()) {
            MemorySegment main = arena.allocateFrom("main", StandardCharsets.UTF_8);
            MemorySegment bk = (MemorySegment) BACKUP_INIT.invokeExact(dst.db, main, db, main);
            if (bk.address() == 0) throw new SqlException(readErr(dst.db));
            try {
                int rc = (int) BACKUP_STEP.invokeExact(bk, -1);
                if (rc != SQLITE_DONE) throw new SqlException(readErr(dst.db));
            } finally {
                int ignored = (int) BACKUP_FINISH.invokeExact(bk);
            }
        } catch (SqlException e) {
            throw e;
        } catch (Throwable t) {
            throw new SqlException(t.getMessage());
        }
    }

    @Override
    public void close() {
        if (db != null && db.address() != 0) {
            try {
                int ignored = (int) CLOSE_V2.invokeExact(db);
            } catch (Throwable ignored) {
            }
            db = null;
        }
    }
}
