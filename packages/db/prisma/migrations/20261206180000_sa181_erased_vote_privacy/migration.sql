-- kv:destructive #321/#372 V1 privacy cutover: erase linkable legacy vote groups and their derived snapshots. Stop old writers and verify isolated restore before deployment.
BEGIN;

ALTER TABLE polls ADD COLUMN vote_statistics_suppressed boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION kv_polls_guard_locked() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.first_valid_vote_at IS NOT NULL THEN
    IF NEW.first_valid_vote_at IS DISTINCT FROM OLD.first_valid_vote_at
      AND NOT (NOT OLD.vote_statistics_suppressed AND NEW.vote_statistics_suppressed
        AND NEW.first_valid_vote_at IS NOT DISTINCT FROM OLD.opens_at) THEN
      RAISE EXCEPTION 'KV_POLL_CONTENT_LOCKED: first_valid_vote_at değiştirilemez' USING ERRCODE='P0001';
    END IF;
    IF NEW.title IS DISTINCT FROM OLD.title OR NEW.description IS DISTINCT FROM OLD.description
      OR NEW.results_visibility IS DISTINCT FROM OLD.results_visibility THEN
      IF NOT (kv_erasing_account(OLD.author_id) AND NEW.author_id=OLD.author_id
        AND NEW.title='Silinmiş içerik' AND NEW.description IS NULL AND NEW.extra_info IS NULL
        AND NEW.price_amount IS NULL AND NEW.price_currency IS NULL AND NEW.status='REMOVED'
        AND NEW.deleted_at IS NOT NULL AND NEW.results_visibility IS NOT DISTINCT FROM OLD.results_visibility) THEN
        RAISE EXCEPTION 'KV_POLL_CONTENT_LOCKED: ilk geçerli oydan sonra içerik değiştirilemez' USING ERRCODE='P0001';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION kv_votes_mark_first_valid() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.invalidated_at IS NULL THEN
    UPDATE polls
    SET first_valid_vote_at = CASE WHEN vote_statistics_suppressed THEN opens_at ELSE now() END
    WHERE id = NEW.poll_id AND first_valid_vote_at IS NULL;
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION kv_keep_vote_statistics_suppressed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'KV_VOTE_STATISTICS_SUPPRESSED' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER polls_vote_statistics_stay_suppressed
BEFORE UPDATE OF vote_statistics_suppressed ON polls
FOR EACH ROW WHEN (OLD.vote_statistics_suppressed AND NOT NEW.vote_statistics_suppressed)
EXECUTE FUNCTION kv_keep_vote_statistics_suppressed();

-- The caller holds affected poll locks in ID order before removing votes.
CREATE FUNCTION kv_suppress_erased_vote_statistics(affected uuid[]) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE poll_options o
  SET vote_count = (SELECT count(*)::int FROM votes v WHERE v.option_id = o.id AND v.invalidated_at IS NULL)
  WHERE o.poll_id = ANY(affected);

  UPDATE polls p
  SET vote_statistics_suppressed = true, snapshots_stale_since = NULL,
      first_valid_vote_at = CASE
        WHEN p.first_valid_vote_at IS NOT NULL AND NOT p.vote_statistics_suppressed THEN p.opens_at
        ELSE p.first_valid_vote_at
      END,
      vote_count = (SELECT count(*)::int FROM votes v WHERE v.poll_id = p.id AND v.invalidated_at IS NULL)
  WHERE p.id = ANY(affected);

  DELETE FROM poll_daily_snapshots WHERE poll_id = ANY(affected);
  DELETE FROM trend_scores WHERE poll_id = ANY(affected);
END;
$$;

-- The old store encoded a timestamp and history even for a single vote. Its data
-- cannot prove membership in a safe group. The cutover does not carry it forward.
LOCK TABLE anonymous_vote_groups IN ACCESS EXCLUSIVE MODE;
SELECT kv_suppress_erased_vote_statistics(ARRAY(
  SELECT DISTINCT poll_id FROM anonymous_vote_groups ORDER BY poll_id
));
DELETE FROM anonymous_vote_groups;
ALTER TABLE anonymous_vote_groups ADD CONSTRAINT anonymous_vote_groups_retired CHECK (false);

CREATE OR REPLACE VIEW statistical_votes AS
SELECT id, poll_id, option_id, user_id, created_at, invalidated_at FROM votes;

CREATE OR REPLACE VIEW statistical_vote_events AS
SELECT id, vote_id, poll_id, user_id, type, from_option_id, to_option_id, occurred_at::timestamptz AS occurred_at
FROM vote_events;

COMMIT;
