#pragma once

#include <sqlite3.h>
#include <cstdint>
#include <optional>
#include <stdexcept>
#include <string>
#include <variant>
#include <vector>

namespace lab {

struct SqlError : std::runtime_error {
    using std::runtime_error::runtime_error;
};

using SqlVal = std::variant<std::nullptr_t, int64_t, double, std::string>;
using SqlRow = std::vector<SqlVal>;

inline bool is_null(const SqlVal& v) { return std::holds_alternative<std::nullptr_t>(v); }
inline int64_t as_int(const SqlVal& v) { return std::get<int64_t>(v); }
inline double as_double(const SqlVal& v) {
    if (std::holds_alternative<double>(v)) return std::get<double>(v);
    return static_cast<double>(std::get<int64_t>(v));
}
inline std::string as_str(const SqlVal& v) { return std::get<std::string>(v); }

class SqliteDb {
public:
    SqliteDb() = default;
    ~SqliteDb() { close(); }

    SqliteDb(const SqliteDb&) = delete;
    SqliteDb& operator=(const SqliteDb&) = delete;
    SqliteDb(SqliteDb&& other) noexcept : db_(other.db_) { other.db_ = nullptr; }
    SqliteDb& operator=(SqliteDb&& other) noexcept {
        if (this != &other) {
            close();
            db_ = other.db_;
            other.db_ = nullptr;
        }
        return *this;
    }

    static SqliteDb open(const std::string& path, int timeout_ms = 5000) {
        return open_flags(path, SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_URI, timeout_ms);
    }

    static SqliteDb open_readonly(const std::string& path, int timeout_ms = 5000) {
        return open_flags(path, SQLITE_OPEN_READONLY | SQLITE_OPEN_URI, timeout_ms);
    }

    void close() {
        if (db_) {
            sqlite3_close_v2(db_);
            db_ = nullptr;
        }
    }

    void exec_script(const std::string& sql) {
        char* err = nullptr;
        int rc = sqlite3_exec(db_, sql.c_str(), nullptr, nullptr, &err);
        if (rc != SQLITE_OK) {
            std::string msg = err ? err : sqlite3_errmsg(db_);
            sqlite3_free(err);
            throw SqlError(msg);
        }
    }

    int64_t exec(const std::string& sql, const std::vector<SqlVal>& params = {}) {
        sqlite3_stmt* stmt = prepare(sql, params);
        int rc = sqlite3_step(stmt);
        if (rc != SQLITE_DONE && rc != SQLITE_ROW) {
            std::string msg = sqlite3_errmsg(db_);
            sqlite3_finalize(stmt);
            throw SqlError(msg);
        }
        sqlite3_finalize(stmt);
        return sqlite3_changes64(db_);
    }

    std::vector<SqlRow> query(const std::string& sql, const std::vector<SqlVal>& params = {}) {
        sqlite3_stmt* stmt = prepare(sql, params);
        int cols = sqlite3_column_count(stmt);
        std::vector<SqlRow> rows;
        while (true) {
            int rc = sqlite3_step(stmt);
            if (rc == SQLITE_DONE) break;
            if (rc != SQLITE_ROW) {
                std::string msg = sqlite3_errmsg(db_);
                sqlite3_finalize(stmt);
                throw SqlError(msg);
            }
            SqlRow row;
            row.reserve(cols);
            for (int i = 0; i < cols; ++i) {
                int type = sqlite3_column_type(stmt, i);
                if (type == SQLITE_NULL) {
                    row.emplace_back(nullptr);
                } else if (type == SQLITE_INTEGER) {
                    row.emplace_back(static_cast<int64_t>(sqlite3_column_int64(stmt, i)));
                } else if (type == SQLITE_FLOAT) {
                    row.emplace_back(sqlite3_column_double(stmt, i));
                } else {
                    const auto* txt = reinterpret_cast<const char*>(sqlite3_column_text(stmt, i));
                    int len = sqlite3_column_bytes(stmt, i);
                    row.emplace_back(std::string(txt ? txt : "", len));
                }
            }
            rows.push_back(std::move(row));
        }
        sqlite3_finalize(stmt);
        return rows;
    }

    std::optional<SqlRow> query_one(const std::string& sql, const std::vector<SqlVal>& params = {}) {
        auto rows = query(sql, params);
        if (rows.empty()) return std::nullopt;
        return rows.front();
    }

    void backup_to(SqliteDb& dst) {
        sqlite3_backup* bk = sqlite3_backup_init(dst.db_, "main", db_, "main");
        if (!bk) throw SqlError(sqlite3_errmsg(dst.db_));
        int rc = sqlite3_backup_step(bk, -1);
        sqlite3_backup_finish(bk);
        if (rc != SQLITE_DONE) throw SqlError(sqlite3_errmsg(dst.db_));
    }

private:
    sqlite3* db_ = nullptr;

    static SqliteDb open_flags(const std::string& path, int flags, int timeout_ms) {
        SqliteDb out;
        int rc = sqlite3_open_v2(path.c_str(), &out.db_, flags, nullptr);
        if (rc != SQLITE_OK) {
            std::string msg = out.db_ ? sqlite3_errmsg(out.db_) : "sqlite open failed";
            out.close();
            throw SqlError(msg);
        }
        sqlite3_busy_timeout(out.db_, timeout_ms);
        return out;
    }

    sqlite3_stmt* prepare(const std::string& sql, const std::vector<SqlVal>& params) {
        sqlite3_stmt* stmt = nullptr;
        if (sqlite3_prepare_v2(db_, sql.c_str(), -1, &stmt, nullptr) != SQLITE_OK) {
            throw SqlError(sqlite3_errmsg(db_));
        }
        for (size_t i = 0; i < params.size(); ++i) {
            int idx = static_cast<int>(i + 1);
            int rc = SQLITE_OK;
            const auto& v = params[i];
            if (std::holds_alternative<std::nullptr_t>(v)) {
                rc = sqlite3_bind_null(stmt, idx);
            } else if (std::holds_alternative<int64_t>(v)) {
                rc = sqlite3_bind_int64(stmt, idx, std::get<int64_t>(v));
            } else if (std::holds_alternative<double>(v)) {
                rc = sqlite3_bind_double(stmt, idx, std::get<double>(v));
            } else {
                const auto& s = std::get<std::string>(v);
                rc = sqlite3_bind_text(stmt, idx, s.data(), static_cast<int>(s.size()), SQLITE_TRANSIENT);
            }
            if (rc != SQLITE_OK) {
                std::string msg = sqlite3_errmsg(db_);
                sqlite3_finalize(stmt);
                throw SqlError(msg);
            }
        }
        return stmt;
    }
};

}  // namespace lab
