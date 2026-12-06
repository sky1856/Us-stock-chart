-- Named job can be safely rescheduled without creating a duplicate.
create extension if not exists pg_cron;
select cron.schedule('ckq-antique-settlement', '* * * * *', 'select ckq_antique_private.settle_due();');
