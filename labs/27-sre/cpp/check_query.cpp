#include "sqlite_db.hpp"

#include <filesystem>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <string>

namespace fs = std::filesystem;

int main() {
    fs::path sql_path = fs::exists("27-sre/duplicates.sql") ? fs::path("27-sre/duplicates.sql") : fs::path("../duplicates.sql");
    std::ifstream ifs(sql_path);
    std::string query((std::istreambuf_iterator<char>(ifs)), std::istreambuf_iterator<char>());

    auto db = lab::SqliteDb::open(":memory:");
    db.exec_script(
        "CREATE TABLE booking(class_id INTEGER, seat_id INTEGER, status TEXT);"
        "INSERT INTO booking VALUES (1,2,'active'),(1,2,'cancelled'),(2,2,'active');");
    if (!db.query(query).empty()) throw std::runtime_error("clean fixture failed");
    db.exec("INSERT INTO booking VALUES (1,2,'active')");
    auto rows = db.query(query);
    if (rows.size() != 1 || lab::as_int(rows[0][0]) != 1 || lab::as_int(rows[0][1]) != 2 || lab::as_int(rows[0][2]) != 2) {
        throw std::runtime_error("conflicting fixture failed");
    }
    std::cout << "Clean and conflicting fixtures passed.\n";
    return 0;
}
