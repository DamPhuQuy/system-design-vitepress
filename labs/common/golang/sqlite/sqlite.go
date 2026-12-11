package sqlite

/*
#cgo LDFLAGS: -lsqlite3
#include <sqlite3.h>
#include <stdlib.h>

static int bind_text_transient(sqlite3_stmt *stmt, int idx, const char *s, int n) {
    return sqlite3_bind_text(stmt, idx, s, n, SQLITE_TRANSIENT);
}
*/
import "C"
import (
	"errors"
	"fmt"
	"unsafe"
)

type DB struct {
	ptr *C.sqlite3
}

type Row struct {
	Values []any
}

func (r Row) Str(i int) string {
	if r.Values[i] == nil {
		return ""
	}
	return r.Values[i].(string)
}

func (r Row) OptStr(i int) (string, bool) {
	if r.Values[i] == nil {
		return "", false
	}
	return r.Values[i].(string), true
}

func (r Row) Int(i int) int64 {
	return r.Values[i].(int64)
}

func (r Row) IsNull(i int) bool {
	return r.Values[i] == nil
}

func Open(path string) (*DB, error) {
	return openFlags(path, C.SQLITE_OPEN_READWRITE|C.SQLITE_OPEN_CREATE|C.SQLITE_OPEN_URI)
}

func OpenReadOnly(path string) (*DB, error) {
	return openFlags(path, C.SQLITE_OPEN_READONLY|C.SQLITE_OPEN_URI)
}

func openFlags(path string, flags C.int) (*DB, error) {
	cs := C.CString(path)
	defer C.free(unsafe.Pointer(cs))
	var ptr *C.sqlite3
	rc := C.sqlite3_open_v2(cs, &ptr, flags, nil)
	if rc != C.SQLITE_OK {
		msg := "sqlite open failed"
		if ptr != nil {
			msg = C.GoString(C.sqlite3_errmsg(ptr))
			C.sqlite3_close(ptr)
		}
		return nil, errors.New(msg)
	}
	C.sqlite3_busy_timeout(ptr, 5000)
	return &DB{ptr: ptr}, nil
}

func (db *DB) SetBusyTimeout(ms int) {
	if db.ptr != nil {
		C.sqlite3_busy_timeout(db.ptr, C.int(ms))
	}
}

func (db *DB) Close() error {
	if db.ptr == nil {
		return nil
	}
	rc := C.sqlite3_close_v2(db.ptr)
	db.ptr = nil
	if rc != C.SQLITE_OK {
		return fmt.Errorf("sqlite3_close_v2 failed: %d", int(rc))
	}
	return nil
}

func (db *DB) ExecScript(sql string) error {
	cs := C.CString(sql)
	defer C.free(unsafe.Pointer(cs))
	var errmsg *C.char
	rc := C.sqlite3_exec(db.ptr, cs, nil, nil, &errmsg)
	if rc != C.SQLITE_OK {
		msg := C.GoString(errmsg)
		C.sqlite3_free(unsafe.Pointer(errmsg))
		return errors.New(msg)
	}
	return nil
}

func (db *DB) prepare(sql string, args ...any) (*C.sqlite3_stmt, error) {
	cs := C.CString(sql)
	defer C.free(unsafe.Pointer(cs))
	var stmt *C.sqlite3_stmt
	if rc := C.sqlite3_prepare_v2(db.ptr, cs, -1, &stmt, nil); rc != C.SQLITE_OK {
		return nil, errors.New(C.GoString(C.sqlite3_errmsg(db.ptr)))
	}
	for i, arg := range args {
		idx := C.int(i + 1)
		var rc C.int
		switch v := arg.(type) {
		case nil:
			rc = C.sqlite3_bind_null(stmt, idx)
		case int:
			rc = C.sqlite3_bind_int64(stmt, idx, C.sqlite3_int64(v))
		case int64:
			rc = C.sqlite3_bind_int64(stmt, idx, C.sqlite3_int64(v))
		case float64:
			rc = C.sqlite3_bind_double(stmt, idx, C.double(v))
		case bool:
			if v {
				rc = C.sqlite3_bind_int64(stmt, idx, 1)
			} else {
				rc = C.sqlite3_bind_int64(stmt, idx, 0)
			}
		case string:
			if len(v) == 0 {
				empty := C.CString("")
				rc = C.bind_text_transient(stmt, idx, empty, 0)
				C.free(unsafe.Pointer(empty))
			} else {
				csArg := C.CString(v)
				rc = C.bind_text_transient(stmt, idx, csArg, C.int(len(v)))
				C.free(unsafe.Pointer(csArg))
			}
		default:
			C.sqlite3_finalize(stmt)
			return nil, fmt.Errorf("unsupported sqlite arg type %T", arg)
		}
		if rc != C.SQLITE_OK {
			msg := C.GoString(C.sqlite3_errmsg(db.ptr))
			C.sqlite3_finalize(stmt)
			return nil, errors.New(msg)
		}
	}
	return stmt, nil
}

func (db *DB) Exec(sql string, args ...any) (int64, error) {
	stmt, err := db.prepare(sql, args...)
	if err != nil {
		return 0, err
	}
	defer C.sqlite3_finalize(stmt)
	rc := C.sqlite3_step(stmt)
	if rc != C.SQLITE_DONE && rc != C.SQLITE_ROW {
		return 0, errors.New(C.GoString(C.sqlite3_errmsg(db.ptr)))
	}
	return int64(C.sqlite3_changes64(db.ptr)), nil
}

func (db *DB) Query(sql string, args ...any) ([]Row, error) {
	stmt, err := db.prepare(sql, args...)
	if err != nil {
		return nil, err
	}
	defer C.sqlite3_finalize(stmt)
	cols := int(C.sqlite3_column_count(stmt))
	var rows []Row
	for {
		rc := C.sqlite3_step(stmt)
		if rc == C.SQLITE_DONE {
			break
		}
		if rc != C.SQLITE_ROW {
			return nil, errors.New(C.GoString(C.sqlite3_errmsg(db.ptr)))
		}
		vals := make([]any, cols)
		for i := 0; i < cols; i++ {
			col := C.int(i)
			switch C.sqlite3_column_type(stmt, col) {
			case C.SQLITE_NULL:
				vals[i] = nil
			case C.SQLITE_INTEGER:
				vals[i] = int64(C.sqlite3_column_int64(stmt, col))
			case C.SQLITE_FLOAT:
				vals[i] = float64(C.sqlite3_column_double(stmt, col))
			default:
				txt := C.sqlite3_column_text(stmt, col)
				n := C.sqlite3_column_bytes(stmt, col)
				vals[i] = C.GoStringN((*C.char)(unsafe.Pointer(txt)), n)
			}
		}
		rows = append(rows, Row{Values: vals})
	}
	return rows, nil
}

func (db *DB) QueryOne(sql string, args ...any) (Row, bool, error) {
	rows, err := db.Query(sql, args...)
	if err != nil {
		return Row{}, false, err
	}
	if len(rows) == 0 {
		return Row{}, false, nil
	}
	return rows[0], true, nil
}

func (db *DB) BackupTo(dst *DB) error {
	mainName := C.CString("main")
	defer C.free(unsafe.Pointer(mainName))
	bk := C.sqlite3_backup_init(dst.ptr, mainName, db.ptr, mainName)
	if bk == nil {
		return errors.New(C.GoString(C.sqlite3_errmsg(dst.ptr)))
	}
	defer C.sqlite3_backup_finish(bk)
	rc := C.sqlite3_backup_step(bk, -1)
	if rc != C.SQLITE_DONE {
		return fmt.Errorf("sqlite backup failed: %d (%s)", int(rc), C.GoString(C.sqlite3_errmsg(dst.ptr)))
	}
	return nil
}
