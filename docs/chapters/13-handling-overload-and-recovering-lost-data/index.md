
<a id="sd-13"></a>

## 13. Handling overload and recovering lost data

Foundation review · [0.4](#sec-0-4) · [0.12](#sec-0-12) · [0.14](#sec-0-14) · [0.15](#sec-0-15)

[Contents](#contents) · [13.1](#sec-13-1) · [13.2](#sec-13-2) · [13.3](#sec-13-3) · [13.4](#sec-13-4) · [13.5](#sec-13-5) · [13.6](#sec-13-6) · [13.7](#sec-13-7) · [13.8](#sec-13-8) · [13.9](#sec-13-9) · [Formulas](#sd-25) · [Worked cases](#math-map)

When registration opens, a student sees a timeout. The database already lists the student as enrolled. Thousands of phones retry at once. The student needs a way to check the outcome. The server needs enough free capacity to finish the transactions that still have time. If the server fails, the team needs to know which confirmations it can honor.

The TủĐề slides discuss rate limits and fault tolerance together on pages 51 and 52. A feedback loop connects them. As service slows, more requests stay in flight. Each holds sockets, memory, or database connections longer. Callers retry, increasing demand just as capacity falls.
