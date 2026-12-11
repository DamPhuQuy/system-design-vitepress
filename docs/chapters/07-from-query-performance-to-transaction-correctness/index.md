
<a id="sd-7"></a>

## 7. From query performance to transaction correctness

Foundation review · [0.9](#sec-0-9) · [0.10](#sec-0-10)

[Contents](#contents) · [7.1](#sec-7-1) · [7.2](#sec-7-2) · [7.3](#sec-7-3) · [7.4](#sec-7-4) · [7.5](#sec-7-5) · [Formulas](#sd-25) · [Worked cases](#math-map)

A student opens the page for a review class, sees one seat left, and clicks Enroll. How quickly can TủĐề find the class? If two students click at once, when can the system promise either of them a seat? An index can help with the first question. The second requires a definition of valid state and an account of every operation that can change it.
