SELECT class_id, seat_id, COUNT(*) AS active_rows
FROM booking
WHERE status = 'active'
GROUP BY class_id, seat_id
HAVING COUNT(*) > 1;
