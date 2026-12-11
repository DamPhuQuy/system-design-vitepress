#include <iostream>
#include <optional>
#include <stdexcept>
#include <string>
#include <utility>

struct Decision {
    std::string status;
    std::optional<std::pair<int, int>> band;
    bool operator==(const Decision&) const = default;
};

static Decision decision(int total, int bad, int unknown, int forecast, int reserve, bool blocked = false) {
    if (total < 0 || bad < 0 || unknown < 0 || forecast < 0 || reserve < 0 || bad + unknown > total) {
        throw std::invalid_argument("invalid counts");
    }
    if (total == 0) return {blocked ? "contain" : "no evidence", std::nullopt};
    int limit = total / 1000;
    int low = limit - bad - unknown;
    int high = limit - bad;
    if (blocked) return {"contain", std::pair{low, high}};
    if (high <= 0 || high < forecast + reserve) return {"hold", std::pair{low, high}};
    if (low <= 0 || low < forecast + reserve) return {"resolve unknowns", std::pair{low, high}};
    return {"review limited rollout", std::pair{low, high}};
}

static void check(bool ok, const char* msg) {
    if (!ok) throw std::runtime_error(msg);
}

int main() {
    const int n = 2400000;
    check(decision(n, 2140, 180, 60, 40) == Decision{"resolve unknowns", std::pair{80, 260}}, "c1");
    check(decision(n, 2140, 30, 60, 40) == Decision{"review limited rollout", std::pair{230, 260}}, "c2");
    check(decision(n, 2401, 0, 0, 0) == Decision{"hold", std::pair{-1, -1}}, "c3");
    check(decision(n, 0, 0, 0, 0, true).status == "contain", "c4");
    check(decision(999, 0, 0, 0, 0).status == "hold", "c5");
    check(decision(0, 0, 0, 0, 0).status == "no evidence", "c6");
    check(decision(0, 0, 0, 0, 0, true).status == "contain", "c7");
    std::cout << "Seven policy checks passed.\n";
    return 0;
}
