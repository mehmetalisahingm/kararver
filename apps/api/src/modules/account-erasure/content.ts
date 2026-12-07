import type { Prisma } from "@kararver/db";

/** Caller has locked subject, communities and all affected polls; erasure record and tombstone exist in this transaction. */
export async function eraseAuthoredContent(tx: Prisma.TransactionClient, userId: string, now: Date): Promise<void> {
  await tx.$queryRaw`SELECT set_config('kararver.erasure_user', ${userId}, true)`;
  const affected = await tx.vote.findMany({
    where: { userId }, distinct: ["pollId"], select: { pollId: true },
  });
  await tx.voteEvent.deleteMany({ where: { userId } });
  await tx.vote.deleteMany({ where: { userId } });
  if (affected.length > 0) {
    await tx.$executeRaw`SELECT kv_suppress_erased_vote_statistics(${affected.map(vote => vote.pollId)}::uuid[])`;
  }

  // Counter deltas use only currently visible comments, matching the normal moderation path.
  await tx.$executeRaw`
    WITH removed AS (SELECT poll_id,parent_id FROM comments WHERE author_id=${userId}::uuid AND status='ACTIVE' AND deleted_at IS NULL),
    counts AS (SELECT poll_id,count(*)::int AS n FROM removed GROUP BY poll_id)
    UPDATE polls p SET comment_count=GREATEST(p.comment_count-counts.n,0) FROM counts WHERE p.id=counts.poll_id`;
  await tx.$executeRaw`
    WITH counts AS (SELECT parent_id,count(*)::int AS n FROM comments WHERE author_id=${userId}::uuid
      AND status='ACTIVE' AND deleted_at IS NULL AND parent_id IS NOT NULL GROUP BY parent_id)
    UPDATE comments c SET reply_count=GREATEST(c.reply_count-counts.n,0) FROM counts WHERE c.id=counts.parent_id`;
  await tx.pollRevision.deleteMany({ where: { poll: { authorId: userId } } });
  await tx.commentRevision.deleteMany({ where: { comment: { authorId: userId } } });
  await tx.pollAddendum.deleteMany({ where: { poll: { authorId: userId } } });
  await tx.pollDecision.deleteMany({ where: { poll: { authorId: userId } } });
  await tx.pollTag.deleteMany({ where: { poll: { authorId: userId } } });
  await tx.pollMedia.deleteMany({ where: { poll: { authorId: userId } } });
  await tx.poll.updateMany({ where: { authorId: userId }, data: {
    title: "Silinmiş içerik", slug: "silinmis", description: null, extraInfo: null, priceAmount: null, priceCurrency: null,
    status: "REMOVED", deletedAt: now, commentsClosedAt: now,
  } });
  await tx.pollOption.updateMany({ where: { poll: { authorId: userId } }, data: { label: "Silinmiş seçenek" } });
  await tx.comment.updateMany({ where: { authorId: userId }, data: { body: "[Silinmiş yorum]", status: "REMOVED", deletedAt: now } });
  // These are preference links; remove them with their cached counters.
  await tx.$executeRaw`
    WITH removed AS (DELETE FROM poll_reactions WHERE user_id=${userId}::uuid RETURNING poll_id,value),
    counts AS (SELECT poll_id,count(*) FILTER(WHERE value='LIKE')::int AS likes,count(*) FILTER(WHERE value='DISLIKE')::int AS dislikes FROM removed GROUP BY poll_id)
    UPDATE polls p SET like_count=GREATEST(p.like_count-counts.likes,0),dislike_count=GREATEST(p.dislike_count-counts.dislikes,0) FROM counts WHERE p.id=counts.poll_id`;
  await tx.$executeRaw`
    WITH removed AS (DELETE FROM comment_reactions WHERE user_id=${userId}::uuid RETURNING comment_id,value),
    counts AS (SELECT comment_id,count(*) FILTER(WHERE value='LIKE')::int AS likes,count(*) FILTER(WHERE value='DISLIKE')::int AS dislikes FROM removed GROUP BY comment_id)
    UPDATE comments c SET like_count=GREATEST(c.like_count-counts.likes,0),dislike_count=GREATEST(c.dislike_count-counts.dislikes,0) FROM counts WHERE c.id=counts.comment_id`;
}
