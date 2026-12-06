select cron.schedule('ckq-blind-g-orders', '* * * * *', 'select ckq_game_round_private.blind_live_process_due();');
