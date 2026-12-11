
<a id="sd-10"></a>

## 10. When can a cache or CDN reuse an answer?

Foundation review · [0.6](#sec-0-6) · [0.8](#sec-0-8) · [0.15](#sec-0-15)

[Contents](#contents) · [10.1](#sec-10-1) · [10.2](#sec-10-2) · [10.3](#sec-10-3) · [10.4](#sec-10-4) · [10.5](#sec-10-5) · [Formulas](#sd-25) · [Worked cases](#math-map)

A student opens the same exam paper three times. Version 7 of the PDF contains the same bytes each time. In the meantime, the student may have lost access and the last seat in the review class may have gone. Caching all three facts in one JSON response for ten minutes gives them all the same freshness policy.

Before choosing Redis, ask who may read each copy, how long it may lag a change at the source, and what happens if every copy disappears. If you cannot reconstruct the data, that store holds business state you need to protect.
