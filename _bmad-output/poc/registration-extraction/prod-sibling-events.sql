BEGIN READ ONLY; SET LOCAL statement_timeout='120s';
WITH pe AS (
  SELECT ep.post_id, e.id AS event_id, e.event_name
  FROM event_posts ep JOIN events e ON e.id = ep.event_id
  WHERE e.deleted_at IS NULL AND e.merged_into_event_id IS NULL),
multi AS (SELECT post_id FROM pe GROUP BY post_id HAVING count(DISTINCT event_id) >= 2)
SELECT row_to_json(r) FROM (
  SELECT pe.post_id, pe.event_id, pe.event_name,
    (SELECT json_agg(json_build_object('t', s.title, 's', s.event_start_date, 'x', s.event_end_date, 'loc', s.location, 'stage', s.stage, 'main', s.is_main_schedule) ORDER BY s.event_start_date) FROM schedules s WHERE s.event_id = pe.event_id) AS sched
  FROM pe JOIN multi USING (post_id)
) r;
ROLLBACK;
