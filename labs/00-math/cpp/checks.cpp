#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <limits>
#include <numeric>
#include <stdexcept>
#include <string>
#include <utility>

struct Fraction {
    int64_t num;
    int64_t den;

    Fraction(int64_t n, int64_t d = 1) {
        if (d == 0) throw std::runtime_error("zero denominator");
        if (d < 0) {
            n = -n;
            d = -d;
        }
        int64_t g = std::gcd(n < 0 ? -n : n, d);
        num = n / g;
        den = d / g;
    }

    Fraction operator-(const Fraction& o) const { return {num * o.den - o.num * den, den * o.den}; }
    Fraction operator*(const Fraction& o) const { return {num * o.num, den * o.den}; }
    Fraction operator/(const Fraction& o) const { return {num * o.den, den * o.num}; }
    double to_double() const { return static_cast<double>(num) / static_cast<double>(den); }
};

static bool is_close(double a, double b) {
    if (a == b) return true;
    if (!std::isfinite(a) || !std::isfinite(b)) return false;
    return std::abs(a - b) <= std::max(1e-7 * std::max(std::abs(a), std::abs(b)), 1e-9);
}

static void check(int ch, double value, double expected, const std::string& unit) {
    if (!is_close(value, expected)) {
        throw std::runtime_error("Mismatch at chapter " + std::to_string(ch));
    }
    std::cout << std::setw(2) << ch << "  " << std::fixed << std::setprecision(5) << std::setw(12)
              << value << "  " << unit << "\n";
}

static double drain(double backlog, double fresh, double capacity) {
    if (std::min({backlog, fresh, capacity}) < 0) throw std::runtime_error("negative workload");
    if (backlog == 0) return 0.0;
    return capacity > fresh ? backlog / (capacity - fresh) : std::numeric_limits<double>::infinity();
}

static std::pair<int64_t, int64_t> allowance(int64_t total, Fraction target, int64_t bad, int64_t unresolved) {
    double t = target.to_double();
    if (!(t >= 0.0 && t <= 1.0 && bad >= 0 && unresolved >= 0 && bad + unresolved <= total)) {
        throw std::runtime_error("invalid population");
    }
    Fraction prod = (Fraction(1) - target) * Fraction(total);
    int64_t limit = prod.num / prod.den;
    return {limit - bad - unresolved, limit - bad};
}

int main() {
    check(0, (14.0 + 6.0) / 10.0, 2.0, "average CPU cores");
    check(1, 975.0 / 1000.0, .975, "lower possible success");
    check(1, (975.0 + 15.0) / 1000.0, .990, "upper possible success");
    check(2, 6.0 * .60 / .009, 400.0, "actions/s under CPU target");
    check(3, 80.0 - std::log(.01) / .1, 126.05170186, "required service rate/s in M/M/1");
    check(4, 2.0 * 8.0 / 40.0, .4, "minimum transfer seconds");
    check(5, 24 + 2, 26, "hours of retry recognition");
    check(6, (5 - 1) * 90 - 320, 40, "spare useful requests/s");
    check(7, 1.0 - (600.0 / 30.0) / (12000.0 / 30.0), .95, "page visit reduction");
    check(8, drain(900, 25, 40), 60, "replica catch-up seconds");
    check(9, .18 * 5000 - 700, 200, "excess writes/s at hot owner");
    check(10, 1.0 - 300.0 / 2000.0, .85, "minimum hit fraction");
    check(11, (60.0 + 12000.0 / 300.0) / .8, 125, "attempts/s to meet deadline");
    check(12, 8.0 * 750 * 500 * 8 / 1e6, 24, "payload Mbit/s");
    check(13, 30 - 18, 12, "minutes of exposure");
    check(13, 60 + 5 - 30, 35, "minutes of interruption");
    check(14, .05 * .08 + .95 * .002, .0059, "aggregate error fraction");
    check(15, 1.0 - std::pow(.98, 50), .6358303199, "chance of at least one trace");
    check(16, (1.0 + 9.0) / (10.0 + 990.0), .01, "fleet failure fraction");
    check(17, 9000.0 / (4.0 - 1.5), 3600, "seconds to reserve");
    double share = (Fraction(80) / ((Fraction(1) - Fraction(999, 1000)) * Fraction(1000000))).to_double();
    check(18, share, .08, "budget share consumed");
    check(19, std::ceil(std::log(.05) / std::log1p(-.01)), 299, "independent trials under stated risk");
    check(20, 1.0 - 160.0 / 200.0, .20, "latency reduction");
    check(21, 9120.0 / (10000.0 - 400.0), .95, "success per start");
    check(21, 9120.0 / 10000.0, .912, "success per scheduled action");
    check(22, 1000.0 * 180 / 900000, .20, "first cost per thousand");
    check(22, 1000.0 * 160 / 640000, .25, "second cost per thousand");
    check(23, 180.0 / 3.0 - 15, 45, "minutes before planned drain");
    check(24, std::ceil((500.0 + 240000.0 / 900.0) / .90), 852, "whole attempts/s required");
    check(25, (120 - 20) / 11, 9, "connections per Pod");
    check(26, 2.0 / 20.0, .1, "change fail rate");
    check(26, 4.0 / 20.0, .2, "deployment rework rate");
    check(27, 42.0 / (50.0 * 9.0 / 60.0 - 1.5), 7, "weeks to labor payback");
    check(28, 2000.0 * 1.5 / 60.0, 50, "staff hours/month before upkeep");
    check(29, 75.0 / (75 + 20 + 5), .75, "timely fraction");
    check(29, 7.0 / 10.0, .7, "workflow recall");

    if (!std::isinf(drain(1, 2, 2)) || drain(0, 2, 2) != 0.0) throw std::runtime_error("boundary cases");
    if (allowance(2400000, Fraction(999, 1000), 2140, 180) != std::pair<int64_t, int64_t>{80, 260}) {
        throw std::runtime_error("budget interval");
    }
    if (allowance(999, Fraction(999, 1000), 1, 0) != std::pair<int64_t, int64_t>{-1, -1}) {
        throw std::runtime_error("overspend must remain visible");
    }
    if (!(1.0 - std::pow(.99, 298) < .95 && .95 <= 1.0 - std::pow(.99, 299))) {
        throw std::runtime_error("threshold check");
    }
    std::cout << "All examples and boundary checks passed. Model assumptions still require evidence.\n";
    return 0;
}
