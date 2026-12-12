BEGIN READ ONLY; SET LOCAL statement_timeout='170s';
SELECT row_to_json(r) FROM (
  SELECT e.id AS event_id, e.event_name AS name, p.id AS post_id, p.account_id, left(p.content, 3000) AS caption,
    (SELECT min(s.event_start_date) FROM schedules s WHERE s.event_id = e.id) AS d0,
    (SELECT max(coalesce(s.event_end_date, s.event_start_date)) FROM schedules s WHERE s.event_id = e.id) AS d1,
    (SELECT s.location FROM schedules s WHERE s.event_id = e.id AND s.location IS NOT NULL ORDER BY s.event_start_date LIMIT 1) AS loc
  FROM events e JOIN event_posts ep ON ep.event_id = e.id JOIN posts p ON p.id = ep.post_id
  WHERE e.deleted_at IS NULL AND e.merged_into_event_id IS NULL AND p.published_at > now() - interval '240 days'
) r;
ROLLBACK;
