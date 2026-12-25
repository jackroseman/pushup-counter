import fs from 'node:fs';
const A='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', B='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', C='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const cfg={algorithmVersion:2,floorDistance:0.08,fullRatio:0.7,goodRatio:0.45,minCountRatio:0.3,topZoneRatio:0.2,minRepIntervalMs:400,minNearDurationMs:80,smoothingWindow:3,proximityImpliesFull:true};
function rec(id, n, period, bottoms, opts={}) {
  const start = opts.start ?? (Date.now() - 60000); const reps=[]; const trace=[];
  let cur=start+500;
  for (let i=0;i<n;i++){ const per = opts.jitter ? period*(i%2?1+opts.jitter:1-opts.jitter) : period; const s=cur, b=s+per*0.45, t=s+per*0.9; cur+=per;
    const bd=bottoms[i%bottoms.length];
    reps.push({index:i+1,timestamp:t,quality:'full',source:'depth',bottomDistance:bd,topDistance:0.42,rangeOfMotion:0.42-bd,depthRatio:0.8,faceLostAtBottom:false,startedAt:s,bottomAt:b,descentMs:b-s,ascentMs:t-b,intervalMs:i?period:null,proximityTouched:false}); }
  const end=cur+500;
  for (let ms=0; ms<=end-start; ms+=100){ let d=0.42; for(const r of reps){ if(Math.abs(ms-(r.bottomAt-start))<=100) d=r.bottomDistance; } trace.push([ms, opts.badTrace?0.42:d]); }
  return {id, startedAt:start, endedAt:end, reps, calibratedTopDistance:0.42, calibrationSamples:60, depthTracking:true, version:2, trace, detectorConfig:cfg, appVersion:'1.2.0', ...opts.extra};
}
const as = (u)=>`set role authenticated; select set_config('request.jwt.claim.sub','${u}',false);`;
const q = (o)=>`'${JSON.stringify(o)}'::jsonb`;
export const steps = [
 ['setup users', `insert into auth.users values ('${A}'),('${B}'),('${C}');`],
 ['A creates profile', `${as(A)} insert into profiles(id,username) values ('${A}','sunny'); reset role;`],
 ['A cannot create B profile (expect ERR)', `${as(A)} insert into profiles(id,username) values ('${B}','fake'); reset role;`],
 ['B,C profiles', `${as(B)} insert into profiles(id,username) values ('${B}','bob'); reset role; ${as(C)} insert into profiles(id,username) values ('${C}','carol'); reset role;`],
 ['A solo set via submit_set', `${as(A)} select submit_set(${q(rec('solo-1',12,1500,[0.15,0.16,0.17]))}); reset role;`],
 ['idempotent retry returns same id', `${as(A)} select count(*) from (select submit_set(${q(rec('solo-1',12,1500,[0.15]))})) x; select count(*) from sets; reset role;`],
 ['A set_metrics', `${as(A)} select total_reps, full_reps, avg_depth_pct, depth_std_pct, depth_consistency, reps_per_minute, tempo_trend, avg_descent_s, active_duration_s from set_metrics; reset role;`],
 ['B cannot see A solo set', `${as(B)} select count(*) from sets; select count(*) from reps; reset role;`],
 ['A tries battle set directly (expect ERR)', `${as(A)} select submit_set(${q({...rec('x',3,1500,[0.15]),challengeId:'00000000-0000-4000-8000-000000000000'})}); reset role;`],
 ['A friend-requests B; B accepts', `${as(A)} select send_friend_request('bob'); reset role; ${as(B)} select respond_friend_request('${A}', true); reset role;`],
 ['A cannot self-accept own request to C (expect ERR)', `${as(A)} insert into friendships(user_low,user_high,requested_by) values ('${A}','${C}','${A}'); update friendships set status='accepted' where user_high='${C}'; reset role;`],
 ['A creates async max_reps battle (id fixed)', `${as(A)} insert into challenges(id,created_by,mode,kind,metric,invite_expires_at,ends_at) values ('11111111-1111-4111-8111-111111111111','${A}','async','best_set','rep_count',now()+interval '1 day',now()+interval '1 day'); select status, (select count(*) from challenge_participants) from challenges; reset role;`],
 ['A invites C (not friend, expect ERR)', `${as(A)} insert into challenge_participants(challenge_id,user_id,invited_by) values ('11111111-1111-4111-8111-111111111111','${C}','${A}'); reset role;`],
 ['A invites B', `${as(A)} insert into challenge_participants(challenge_id,user_id,invited_by) values ('11111111-1111-4111-8111-111111111111','${B}','${A}'); reset role;`],
 ['C cannot see battle', `${as(C)} select count(*) from challenges; reset role;`],
 ['creator A submits attempt while pending (service role path)', `select set_config('request.jwt.claim.sub','',false); set role service_role; select public.submit_set(${q({...rec('b1-a',20,1400,[0.14,0.15]),challengeId:'11111111-1111-4111-8111-111111111111',userId:A})}) is not null; reset role;`],
 ['A second attempt (expect ERR no attempts left)', `select set_config('request.jwt.claim.sub','',false); set role service_role; select public.submit_set(${q({...rec('b1-a2',25,1400,[0.14]),challengeId:'11111111-1111-4111-8111-111111111111',userId:A})}); reset role;`],
 ['B cannot change invited_by (expect ERR)', `${as(B)} update challenge_participants set invited_by='${B}' where user_id='${B}'; reset role;`],
 ['B accepts -> battle active', `${as(B)} update challenge_participants set status='accepted' where user_id='${B}'; select status from challenges; reset role;`],
 ['B sees A battle set + reps', `${as(B)} select count(*) from sets; select count(*) from reps; reset role;`],
 ['B submits with bad trace & some shallow reps', `select set_config('request.jwt.claim.sub','',false); set role service_role; select public.submit_set(${q({...rec('b1-b',22,1300,[0.14,0.30],{badTrace:false}),challengeId:'11111111-1111-4111-8111-111111111111',userId:B})}) is not null; reset role;`],
 ['rep_metrics quality spread for B', `${as(B)} select quality, count(*), min(implausible_reason) from rep_metrics where user_id='${B}' group by 1 order by 1; reset role;`],
 ['standings (provisional)', `${as(A)} select user_id=('${A}')::uuid as is_a, valid_reps, metric_value, rank, is_winner, attempts_used from challenge_standings order by rank; reset role;`],
 ['finalize -> completed', `select finalize_challenges(); select status from challenges;`],
 ['standings final', `${as(B)} select user_id=('${A}')::uuid as is_a, valid_reps, metric_value, rank, is_winner from challenge_standings order by rank; reset role;`],
 ['user_stats A', `${as(A)} select (select count(*) from sets where user_id='${A}') as total_sets, (select count(*) from challenge_standings where user_id='${A}' and challenge_status='completed' and is_winner) as challenges_won; reset role;`],
 ['realtime: B can join battle channel, C cannot', `${as(B)} select set_config('realtime.topic','battle:11111111-1111-4111-8111-111111111111',false); select private.can_join_challenge_channel(realtime.topic()); reset role; ${as(C)} select private.can_join_challenge_channel('battle:11111111-1111-4111-8111-111111111111'), private.can_join_challenge_channel('garbage'); reset role;`],
 ['live battle: create, accept, ready x2 -> starts_at set', `${as(A)} insert into challenges(id,created_by,mode,kind,metric,duration_s,invite_expires_at) values ('22222222-2222-4222-8222-222222222222','${A}','live','best_set','rep_count',60,now()+interval '10 minutes'); insert into challenge_participants(challenge_id,user_id,invited_by) values ('22222222-2222-4222-8222-222222222222','${B}','${A}'); reset role; ${as(B)} update challenge_participants set status='accepted', responded_at=now() where challenge_id='22222222-2222-4222-8222-222222222222' and user_id='${B}'; update challenge_participants set ready_at=now() where challenge_id='22222222-2222-4222-8222-222222222222' and user_id='${B}'; reset role; ${as(A)} update challenge_participants set ready_at=now() where challenge_id='22222222-2222-4222-8222-222222222222' and user_id='${A}'; select status, starts_at is not null from challenges where id='22222222-2222-4222-8222-222222222222'; reset role;`],
 ['live: ready after start (expect ERR)', `${as(A)} update challenge_participants set ready_at=null where challenge_id='22222222-2222-4222-8222-222222222222' and user_id='${A}'; reset role;`],
 ['live timed: B set started on time is valid; timed window caps reps', `update challenges set starts_at = now() - interval '61 seconds' where id='22222222-2222-4222-8222-222222222222'; select set_config('request.jwt.claim.sub','',false); set role service_role; select public.submit_set(${q({...rec('live-b',40,1600,[0.14,0.15],{start:Date.now()-61000}),challengeId:'22222222-2222-4222-8222-222222222222',userId:B})}) is not null; reset role; ${as(B)} select valid_reps, metric_value from challenge_standings where challenge_id='22222222-2222-4222-8222-222222222222' and user_id='${B}'; reset role;`],
 ['A finally submits async attempt -> finalize completes', `select set_config('request.jwt.claim.sub','',false); set role service_role; select public.submit_set(${q({...rec('b1-a',15,1400,[0.14]),challengeId:'11111111-1111-4111-8111-111111111111',userId:A})}) is not null; reset role; select finalize_challenges(); select status from challenges where id='11111111-1111-4111-8111-111111111111';`],
 ['A second attempt (expect ERR no attempts left)', `select set_config('request.jwt.claim.sub','',false); set role service_role; select public.submit_set(${q({...rec('b1-a2',25,1400,[0.14]),challengeId:'11111111-1111-4111-8111-111111111111',userId:A})}); reset role;`],
 ['final standings + stats', `${as(A)} select user_id=('${A}')::uuid as is_a, valid_reps, rank, is_winner from challenge_standings where challenge_id='11111111-1111-4111-8111-111111111111' order by rank; select count(*) filter (where challenge_status='completed') as challenges_played, count(*) filter (where is_winner) as challenges_won, count(*) filter (where challenge_status='completed' and not is_winner and not (rank = 1 and metric_value is not null)) as challenges_lost from challenge_standings where user_id='${B}'; reset role;`],
 ['check constraint: live multi_day as superuser (expect ERR)', `insert into challenges(created_by,mode,kind,invite_expires_at,ends_at) values ('${A}','live','total',now()+interval '1 hour',now()+interval '7 days');`],
 ['bad-trace cheat: reps not in trace flagged', `select set_config('request.jwt.claim.sub','',false); insert into challenges(id,created_by,mode,kind,metric,invite_expires_at,ends_at) values ('33333333-3333-4333-8333-333333333333','${A}','async','best_set','rep_count',now()+interval '1 day',now()+interval '1 day'); set role service_role; select public.submit_set(${q({...rec('cheat',30,700,[0.14],{badTrace:true}),challengeId:'33333333-3333-4333-8333-333333333333',userId:A})}) is not null; reset role; select implausible_reason, count(*) from rep_metrics rm join sets s on s.id=rm.set_id where s.client_set_id='cheat' group by 1;`],

 ['quality rule: min_quality shallow rejected (expect ERR)', `insert into challenges(created_by,mode,kind,min_quality,invite_expires_at,ends_at) values ('${A}','async','best_set','shallow',now()+interval '1 hour',now()+interval '1 day');`],
 ['timed must rank by rep_count (expect ERR)', `insert into challenges(created_by,mode,kind,metric,duration_s,invite_expires_at,ends_at) values ('${A}','async','best_set','form_score',60,now()+interval '1 hour',now()+interval '1 day');`],
 ['tempo_score is speed-independent', `select tempo_score(10, 1000, 0) fast_steady, tempo_score(10, 3000, 0) slow_steady, tempo_score(10, 1000, 300) jittery, tempo_score(1, 1000, 0) too_few;`],
 ['async timed: equal good reps, tempo consistency breaks tie', `select set_config('request.jwt.claim.sub','',false); insert into challenges(id,created_by,mode,kind,metric,duration_s,invite_expires_at,ends_at) values ('44444444-4444-4444-8444-444444444444','${A}','async','best_set','rep_count',60,now()+interval '1 day',now()+interval '1 day'); insert into challenge_participants(challenge_id,user_id,invited_by,status) values ('44444444-4444-4444-8444-444444444444','${B}','${A}','invited'); update challenge_participants set status='accepted', responded_at=now() where challenge_id='44444444-4444-4444-8444-444444444444' and user_id='${B}'; set role service_role; select public.submit_set(${q({...rec('tt-a',20,1500,[0.14],{jitter:0.3}),challengeId:'44444444-4444-4444-8444-444444444444',userId:A})}) is not null; select public.submit_set(${q({...rec('tt-b',20,2500,[0.14]),challengeId:'44444444-4444-4444-8444-444444444444',userId:B})}) is not null; reset role; select user_id=('${A}')::uuid is_a, valid_reps, tempo_score, rank, locked from challenge_standings where challenge_id='44444444-4444-4444-8444-444444444444' order by rank;`],
 ['finalize locks timed result', `select finalize_challenges(); select user_id=('${A}')::uuid is_a, valid_reps, tempo_score, rank, is_winner, locked from challenge_standings where challenge_id='44444444-4444-4444-8444-444444444444' order by rank; select count(*) from challenge_results where challenge_id='44444444-4444-4444-8444-444444444444';`],
 ['post-lock moderation flag: live calc changes, locked result does not', `insert into set_flags(set_id, flagged_by, reason, excludes) select id, '${A}', 'test', true from sets where client_set_id='tt-b'; select (select valid_reps from challenge_standings_live where challenge_id='44444444-4444-4444-8444-444444444444' and user_id='${B}') live_b, (select valid_reps from challenge_standings where challenge_id='44444444-4444-4444-8444-444444444444' and user_id='${B}') locked_b, (select is_winner from challenge_standings where challenge_id='44444444-4444-4444-8444-444444444444' and user_id='${B}') still_winner;`],
 ['service role cannot update locked result (expect ERR)', `set role service_role; update challenge_results set is_winner = not is_winner where challenge_id='44444444-4444-4444-8444-444444444444'; reset role;`],
 ['user cannot insert into challenge_results (expect ERR)', `${as(A)} insert into challenge_results(challenge_id,user_id,participant_status,valid_reps,rank,is_winner,metric,scoring_version,attempts_used) values ('44444444-4444-4444-8444-444444444444','${A}','accepted',99,1,true,'rep_count',1,1); reset role;`],
 ['B sees locked result; C does not', `${as(B)} select count(*) from challenge_standings where challenge_id='44444444-4444-4444-8444-444444444444'; reset role; ${as(C)} select count(*) from challenge_standings where challenge_id='44444444-4444-4444-8444-444444444444'; select count(*) from challenge_results; reset role;`],
 ['draw: identical sets -> no winner, stats count draw', `select set_config('request.jwt.claim.sub','',false); insert into challenges(id,created_by,mode,kind,metric,invite_expires_at,ends_at) values ('55555555-5555-4555-8555-555555555555','${A}','async','best_set','rep_count',now()+interval '1 day',now()+interval '1 day'); insert into challenge_participants(challenge_id,user_id,invited_by) values ('55555555-5555-4555-8555-555555555555','${B}','${A}'); update challenge_participants set status='accepted', responded_at=now() where challenge_id='55555555-5555-4555-8555-555555555555' and user_id='${B}'; set role service_role; select public.submit_set(${q({...rec('dd-a',10,1500,[0.14]),challengeId:'55555555-5555-4555-8555-555555555555',userId:A})}) is not null; select public.submit_set(${q({...rec('dd-b',10,1500,[0.14]),challengeId:'55555555-5555-4555-8555-555555555555',userId:B})}) is not null; reset role; select finalize_challenges(); select rank, is_winner from challenge_standings where challenge_id='55555555-5555-4555-8555-555555555555'; ${as(A)} select count(*) filter (where challenge_status='completed') as challenges_played, count(*) filter (where is_winner) as challenges_won, count(*) filter (where challenge_status='completed' and not is_winner and rank = 1 and metric_value is not null) as challenges_drawn, count(*) filter (where challenge_status='completed' and not is_winner and not (rank = 1 and metric_value is not null)) as challenges_lost from challenge_standings where user_id='${A}'; reset role;`],
 ['shallow reps never count (B async set had 11 shallow of 22)', `select valid_reps from challenge_standings where challenge_id='11111111-1111-4111-8111-111111111111' and user_id='${B}';`],
 ['settings: anon can read app settings', `set role anon; select value from app_settings where key='async_max_participants'; reset role;`],
 ['settings: battle copies form weights at creation; later change does not alter it', `select set_config('request.jwt.claim.sub','',false); update app_settings set value='{"depth":0.6,"consistency":0.2,"tempo":0.2}' where key='form_score_weights'; insert into challenges(id,created_by,mode,kind,metric,invite_expires_at,ends_at) values ('66666666-6666-4666-8666-666666666666','${A}','async','best_set','form_score',now()+interval '1 day',now()+interval '1 day'); update app_settings set value='{"depth":0.5,"consistency":0.3,"tempo":0.2}' where key='form_score_weights'; select form_weights->>'depth' as depth from challenges where id='66666666-6666-4666-8666-666666666666';`],
 ['settings: form score uses the battle weights', `select battle_metric_value('form_score',1::smallint,5::smallint,10,80,0,9,1000,0,'{"depth":0.6,"consistency":0.2,"tempo":0.2}') w602020, battle_metric_value('form_score',1::smallint,5::smallint,10,80,0,9,1000,0,'{"depth":0.5,"consistency":0.3,"tempo":0.2}') w503020;`],
 ['settings: async battle over the participant cap (expect ERR)', `insert into challenges(created_by,mode,kind,max_participants,invite_expires_at,ends_at) values ('${A}','async','best_set',9,now()+interval '1 hour',now()+interval '1 day');`],
 ['settings: live battle cap comes from settings', `insert into challenges(id,created_by,mode,kind,max_participants,invite_expires_at) values ('77777777-7777-4777-8777-777777777777','${A}','live','best_set',5,now()+interval '10 minutes'); select max_participants from challenges where id='77777777-7777-4777-8777-777777777777';`],
 ['settings: users cannot change settings (expect ERR)', `${as(A)} update app_settings set value='99' where key='async_max_participants'; reset role;`],
 ['invalid enum combo: live multi_day (expect ERR)', `${as(A)} insert into challenges(created_by,mode,kind,invite_expires_at,starts_at,ends_at) values ('${A}','live','total',now()+interval '1 hour',now(),now()+interval '7 days'); reset role;`],
 ['B deletes own battle set (expect 0 rows)', `${as(B)} with d as (delete from sets where user_id='${B}' and challenge_id is not null returning 1) select count(*) from d; reset role;`],
 ['anon sees nothing (expect ERR)', `set role anon; select count(*) from profiles; reset role;`],
];

// Expected results per step title. `rows` = result sets (excluding set_config) as arrays of rows.
// Titles containing "expect ERR" must fail; every other step must succeed.
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };
export const checks = {
  'idempotent retry returns same id': (r) => ok(r[1][0].count === 1, 'duplicate set'),
  'B cannot see A solo set': (r) => ok(r[0][0].count === 0 && r[1][0].count === 0, 'RLS leak'),
  'C cannot see battle': (r) => ok(r[0][0].count === 0, 'RLS leak'),
  'B accepts -> battle active': (r) => ok(r[0][0].status === 'active', 'not active'),
  'standings (provisional)': (r) => ok(r[0][0].is_a && r[0][0].valid_reps === 20 && r[0][1].valid_reps === 11 && r[0][0].is_winner === false, 'bad provisional standings'),
  'finalize -> completed': (r) => ok(r[1][0].status === 'completed', 'not completed'),
  'standings final': (r) => ok(r[0][0].is_a && r[0][0].is_winner === true && r[0][1].is_winner === false, 'bad final standings'),
  'user_stats A': (r) => ok(r[0][0].challenges_won === 1 && r[0][0].total_sets === 2, 'bad stats'),
  'realtime: B can join battle channel, C cannot': (r) => ok(r[0][0].can_join_challenge_channel === true && r[1][0].can_join_challenge_channel === false, 'realtime auth'),
  'live battle: create, accept, ready x2 -> starts_at set': (r) => ok(r[0][0].status === 'active' && r[0][0]['?column?'] === true, 'live start'),
  'live timed: B set started on time is valid; timed window caps reps': (r) => ok(r[1][0].valid_reps === 37, 'timed cap ' + JSON.stringify(r[1])),
  'bad-trace cheat: reps not in trace flagged': (r) => ok(r[1][0].implausible_reason === 'not_in_trace' && r[1][0].count === 30, 'cheat not flagged'),
  'tempo_score is speed-independent': (r) => ok(r[0][0].fast_steady === r[0][0].slow_steady && Number(r[0][0].jittery) === 70 && r[0][0].too_few === null, 'tempo'),
  'async timed: equal good reps, tempo consistency breaks tie': (r) => ok(r[2][0].is_a === false && r[2][0].valid_reps === r[2][1].valid_reps && r[2][0].rank === 1 && r[2][1].rank === 2, 'tempo tiebreak'),
  'finalize locks timed result': (r) => ok(r[1][0].locked === true && r[1][0].is_winner === true && r[2][0].count === 2, 'lock'),
  'post-lock moderation flag: live calc changes, locked result does not': (r) => ok(r[0][0].live_b === 0 && r[0][0].locked_b === 20 && r[0][0].still_winner === true, 'lock changed'),
  'B sees locked result; C does not': (r) => ok(r[0][0].count === 2 && r[1][0].count === 0 && r[2][0].count === 0, 'results RLS'),
  'draw: identical sets -> no winner, stats count draw': (r) => ok(r[3].every((x) => x.rank === 1 && x.is_winner === false) && r[4][0].challenges_drawn === 1, 'draw'),
  'shallow reps never count (B async set had 11 shallow of 22)': (r) => ok(r[0][0].valid_reps === 11, 'shallow counted'),
  'settings: anon can read app settings': (r) => ok(r[0][0].value === 8, 'settings read'),
  'settings: battle copies form weights at creation; later change does not alter it': (r) => ok(r[0][0].depth === '0.6', 'weights not copied'),
  'settings: form score uses the battle weights': (r) => ok(Number(r[0][0].w602020) === 88 && Number(r[0][0].w503020) === 90, 'weights ' + JSON.stringify(r[0])),
  'settings: live battle cap comes from settings': (r) => ok(r[0][0].max_participants === 2, 'live cap'),
  'B deletes own battle set (expect 0 rows)': (r) => ok(r[0][0].count === 0, 'deleted battle set'),
};
steps.push(
  ['hardening: users cannot call finalize_challenges (expect ERR)', `${as(A)} select public.finalize_challenges(); reset role;`],
  ['hardening: helpers are not in the public schema', `select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('are_friends','is_challenge_member','can_join_challenge_channel');`],
);
checks['hardening: helpers are not in the public schema'] = (r) => ok(r[0][0].count === 0, 'helpers still public');

const D='dddddddd-dddd-4ddd-8ddd-dddddddddddd', E='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const TOKEN='ExponentPushToken[abc123]';
steps.push(
  ['identity: setup D and E', `insert into auth.users values ('${D}'),('${E}'); ${as(D)} insert into profiles(id,username,display_name,time_zone) values ('${D}','dana','Dana','America/New_York'); reset role; ${as(E)} insert into profiles(id,username) values ('${E}','erin'); reset role;`],
  ['identity: username_available', `${as(D)} select username_available('dana') taken, username_available('new_name') free, username_available('No Caps') bad, username_available('ab') short, username_available(null) nul; reset role;`],
  ['identity: anon cannot call username_available (expect ERR)', `set role anon; select username_available('x_y_z'); reset role;`],
  ['identity: duplicate username, any case (expect ERR)', `${as(E)} update profiles set username='DANA' where id='${E}'; reset role;`],
  ['identity: user updates own profile', `${as(D)} update profiles set display_name='Dana R', time_zone='Europe/Paris' where id='${D}'; select display_name, time_zone from profiles where id='${D}'; reset role;`],
  ['identity: user cannot update another profile (0 rows)', `${as(E)} update profiles set display_name='hacked' where id='${D}'; reset role; select display_name from profiles where id='${D}';`],
  ['identity: register_device is idempotent', `${as(D)} select register_device('install-0001','iPhone17,1','26.1') = register_device('install-0001','iPhone17,1','26.2') same; select count(*), max(os_version) os from devices; reset role;`],
  ['identity: register_device requires sign-in (expect ERR)', `set role authenticated; select set_config('request.jwt.claim.sub','',false); select register_device('install-0001'); reset role;`],
  ['identity: register_push_token', `${as(D)} select register_push_token((select id from devices where installation_id='install-0001'), '${TOKEN}'); select count(*) from push_tokens; reset role;`],
  ['identity: registering the same token again does not rewrite the row', `create temporary table tok_snap as select ctid as row_tid, updated_at, disabled_at from push_tokens where expo_push_token='${TOKEN}'; ${as(D)} select register_push_token((select id from devices where installation_id='install-0001'), '${TOKEN}'); reset role; select t.ctid = s.row_tid as same_row, t.updated_at = s.updated_at as same_time, t.disabled_at is null as enabled from push_tokens t join tok_snap s on true; update push_tokens set disabled_at = now() where expo_push_token='${TOKEN}'; ${as(D)} select register_push_token((select id from devices where installation_id='install-0001'), '${TOKEN}'); reset role; select (select disabled_at is null from push_tokens where expo_push_token='${TOKEN}') as reenabled, count(*)::int as n from push_tokens where expo_push_token='${TOKEN}'; drop table tok_snap;`],
  ['identity: cannot register a token for someone else device (expect ERR)', `${as(E)} select register_push_token((select id from devices where user_id='${D}' limit 1), '${TOKEN}'); reset role;`],
  ['identity: E cannot see D devices or tokens', `${as(E)} select count(*) from devices; select count(*) from push_tokens; reset role;`],
  ['identity: same phone, other account -> token moves', `${as(E)} select register_push_token(register_device('install-0001','iPhone17,1','26.2'), '${TOKEN}'); reset role; select d.user_id = '${E}'::uuid moved, count(*) over () n from push_tokens t join devices d on d.id = t.device_id;`],
  ['identity: invalid token format (expect ERR)', `${as(E)} select register_push_token((select id from devices where user_id='${E}'), 'not-a-token'); reset role;`],
  ['identity: solo sync upload (v2 + legacy v1)', `${as(D)} select submit_set(${q(rec('1730000000000',5,1500,[0.15]))}) is not null; select submit_set(${q({id:'1690000000000',startedAt:1690000000000,endedAt:1690000060000,reps:[{index:1,timestamp:1690000005000,quality:'good',source:'proximity',bottomDistance:null,topDistance:null,faceLostAtBottom:false}],calibratedTopDistance:null,depthTracking:false})}) is not null; select client_set_id, data_version from sets where user_id='${D}' order by 1; reset role;`],
  ['identity: D creates a battle with E; E deletes account', `${as(D)} select send_friend_request('erin'); reset role; ${as(E)} select respond_friend_request('${D}', true); select submit_set(${q(rec('e-solo',4,1500,[0.15]))}); insert into challenges(id,created_by,mode,kind,metric,invite_expires_at,ends_at) values ('7e7e7e7e-7e7e-4e7e-8e7e-7e7e7e7e7e7e','${E}','async','best_set','rep_count',now()+interval '1 day',now()+interval '1 day'); insert into challenge_participants(challenge_id,user_id,invited_by) values ('7e7e7e7e-7e7e-4e7e-8e7e-7e7e7e7e7e7e','${D}','${E}'); reset role; ${as(D)} update challenge_participants set status='accepted' where challenge_id='7e7e7e7e-7e7e-4e7e-8e7e-7e7e7e7e7e7e' and user_id='${D}'; reset role; select set_config('request.jwt.claim.sub','',false); set role service_role; select public.submit_set(${q({...rec('del-e',10,1500,[0.14]),challengeId:'7e7e7e7e-7e7e-4e7e-8e7e-7e7e7e7e7e7e',userId:E})}) is not null; select public.submit_set(${q({...rec('del-d',12,1500,[0.14]),challengeId:'7e7e7e7e-7e7e-4e7e-8e7e-7e7e7e7e7e7e',userId:D})}) is not null; reset role; select finalize_challenges(); ${as(E)} select delete_my_account(); reset role; select (select count(*) from auth.users where id='${E}') users, (select count(*) from profiles where id='${E}') profiles, (select count(*) from devices where user_id='${E}') devices, (select count(*) from push_tokens) tokens, (select count(*) from friendships where '${E}' in (user_low,user_high)) friends, (select count(*) from challenge_participants where user_id='${E}') parts, (select count(*) from sets where user_id='${E}') e_sets, (select count(*) from challenges where id='7e7e7e7e-7e7e-4e7e-8e7e-7e7e7e7e7e7e' and created_by is null) orphan_challenges, (select count(*) from challenge_results where challenge_id='7e7e7e7e-7e7e-4e7e-8e7e-7e7e7e7e7e7e') results, (select count(*) from challenge_participants where challenge_id='7e7e7e7e-7e7e-4e7e-8e7e-7e7e7e7e7e7e' and invited_by is null) uninvited;`],
  ['identity: delete_my_account requires sign-in (expect ERR)', `set role authenticated; select set_config('request.jwt.claim.sub','',false); select delete_my_account(); reset role;`],
  ['identity: anon cannot delete accounts (expect ERR)', `set role anon; select delete_my_account(); reset role;`],
  ['identity: D account and sets untouched', `select count(*) from sets where user_id='${D}';`],
  ['identity: users still cannot null invited_by directly (expect ERR)', `${as(B)} update challenge_participants set invited_by=null where user_id='${B}' and invited_by is not null; reset role;`],
  ['identity: results still locked for direct updates (expect ERR)', `set role service_role; update challenge_results set best_set_id=null where best_set_id is not null; reset role;`],
);
Object.assign(checks, {
  'identity: username_available': (r) => ok(r[0][0].taken === false && r[0][0].free === true && r[0][0].bad === false && r[0][0].short === false && r[0][0].nul === false, 'username_available ' + JSON.stringify(r[0])),
  'identity: user updates own profile': (r) => ok(r[0][0].display_name === 'Dana R' && r[0][0].time_zone === 'Europe/Paris', 'profile update'),
  'identity: user cannot update another profile (0 rows)': (r) => ok(r[0][0].display_name === 'Dana R', 'profile hijack'),
  'identity: register_device is idempotent': (r) => ok(r[0][0].same === true && r[1][0].count === 1 && r[1][0].os === '26.2', 'device upsert'),
  'identity: register_push_token': (r) => ok(r[1][0].count === 1, 'token'),
  'identity: registering the same token again does not rewrite the row': (r) => {
    const same = r.find((set) => set[0] && 'same_row' in set[0])[0];
    const again = r.find((set) => set[0] && 'reenabled' in set[0])[0];
    ok(same.same_row === true && same.same_time === true && same.enabled === true, 'noop ' + JSON.stringify(same));
    ok(again.reenabled === true && Number(again.n) === 1, 'reenable ' + JSON.stringify(again));
  },
  'identity: E cannot see D devices or tokens': (r) => ok(r[0][0].count === 0 && r[1][0].count === 0, 'device RLS'),
  'identity: same phone, other account -> token moves': (r) => { const x = r[r.length - 1]; ok(x.length === 1 && x[0].moved === true, 'token move ' + JSON.stringify(x)); },
  'identity: solo sync upload (v2 + legacy v1)': (r) => ok(r[2].length === 2 && r[2][0].data_version === 1 && r[2][1].data_version === 2, 'sync ' + JSON.stringify(r[2])),
  'identity: D creates a battle with E; E deletes account': (r) => {
    const x = r[r.length - 1][0];
    ok(x.users === 0 && x.profiles === 0 && x.devices === 0 && x.tokens === 0 && x.friends === 0 && x.parts === 0 && x.e_sets === 0 && x.orphan_challenges === 1 && x.results === 1 && x.uninvited === 1, 'delete ' + JSON.stringify(x));
  },
  'identity: D account and sets untouched': (r) => ok(r[0][0].count === 3, 'D sets'),
});

const F='f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0', G='a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', H='b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
// Generated ids (challenges, tokens) are kept in a scratch table between steps.
const ctx = (k) => `(select v from test_ctx where k='${k}')`;
const battleSet = (id, n, k, user, bottoms = [0.14]) =>
  `select set_config('request.jwt.claim.sub','',false); set role service_role; select public.submit_set(${q(rec(id, n, 1400, bottoms))} || jsonb_build_object('challengeId', ${ctx(k)}, 'userId', '${user}')) is not null; reset role;`;
const outbox = (kind, user, k) => `(select count(*) from private.notification_outbox where kind='${kind}' and user_id='${user}'${k ? ` and challenge_id=${ctx(k)}::uuid` : ''})`;
const create = (k, body, ids, tk) =>
  `with c as (select create_challenge(${q(body)} || jsonb_build_object('friendIds', jsonb_build_array(${ids.map((i) => `'${i}'`).join(',')}))) r) insert into test_ctx select '${k}', r->>'challengeId' from c${tk ? ` union all select '${tk}', r->>'inviteToken' from c` : ''} on conflict (k) do update set v = excluded.v;`;

steps.push(
  ['p3: setup F, G, H', `create table test_ctx (k text primary key, v text); grant all on test_ctx to authenticated, anon, service_role; delete from private.notification_outbox; insert into auth.users values ('${F}'),('${G}'),('${H}'); insert into profiles(id,username,display_name) values ('${F}','fred','Fred'),('${H}','hank',null); insert into profiles(id,username,time_zone) values ('${G}','gina','America/New_York');`],
  ['p3: direct friendship insert is denied (expect ERR)', `${as(F)} insert into friendships(user_low,user_high,requested_by) values (least('${F}'::uuid,'${G}'::uuid),greatest('${F}'::uuid,'${G}'::uuid),'${F}'); reset role;`],
  ['p3: direct friendship update is denied (expect ERR)', `${as(A)} update friendships set status='blocked'; reset role;`],
  ['p3: F requests G by username (any case)', `${as(F)} select send_friend_request('GINA') r; select send_friend_request('gina') again; reset role; select ${outbox('friend_request', G)} n;`],
  ['p3: unknown username (expect ERR)', `${as(F)} select send_friend_request('nobody_here'); reset role;`],
  ['p3: F cannot accept own request (expect ERR)', `${as(F)} select respond_friend_request('${G}', true); reset role;`],
  ['p3: G requesting back accepts', `${as(G)} select send_friend_request('fred') r; reset role; select ${outbox('friend_accepted', F)} n;`],
  ['p3: my_friends + search_users', `${as(F)} select username, relation from my_friends(); select username, relation from search_users('gi'); select count(*) from search_users('h'); select username, relation from search_users('ha'); select count(*) from search_users('%%'); reset role;`],
  ['p3: H blocks F: F cannot find H or see the block', `${as(H)} select block_user('${F}'); reset role; ${as(F)} select count(*) from search_users('ha'); select count(*) from friendships where '${H}' in (user_low,user_high); reset role; ${as(H)} select relation from my_friends(); reset role;`],
  ['p3: F cannot add H after the block (expect ERR)', `${as(F)} select send_friend_request('hank'); reset role;`],
  ['p3: only the blocker can unblock', `${as(F)} select unblock_user('${H}'); select remove_friend('${H}'); reset role; select count(*) from friendships where status='blocked'; ${as(H)} select unblock_user('${F}'); reset role; select count(*) from friendships where status='blocked';`],
  ['p3: friend_challenge_record needs friendship (expect ERR)', `${as(F)} select friend_challenge_record('${H}'); reset role;`],
  ['p3: create_challenge rejects live (expect ERR)', `${as(F)} select create_challenge(${q({ mode: 'live', kind: 'best_set', friendIds: [G] })}); reset role;`],
  ['p3: create_challenge rejects non-friends (expect ERR)', `${as(F)} select create_challenge(${q({ kind: 'best_set', friendIds: [H] })}); reset role;`],
  ['p3: create_challenge rejects a 45 s timed battle (expect ERR)', `${as(F)} select create_challenge(${q({ kind: 'best_set', durationS: 45, friendIds: [G] })}); reset role;`],
  ['p3: create_challenge rejects a deadline past the max (expect ERR)', `${as(F)} select create_challenge(${q({ kind: 'best_set', deadlineHours: 500, friendIds: [G] })}); reset role;`],
  ['p3: create_challenge needs someone to invite (expect ERR)', `${as(F)} select create_challenge(${q({ kind: 'best_set' })}); reset role;`],
  ['p3: F creates a max-reps battle with G + an invite link', `${as(F)} ${create('b1', { kind: 'best_set', inviteLink: true }, [G], 't1')} reset role; select status, max_participants, attempts_allowed, ends_at >= invite_expires_at and ends_at <= now() + interval '24 hours' deadline_ok, (select count(*) from challenge_participants p where p.challenge_id = b.id) parts from challenges b where id = ${ctx('b1')}::uuid; select ${outbox('challenge_invite', G, 'b1')} n;`],
  ['p3: anon previews the invite link', `set role anon; select invite_preview(${ctx('t1')}) p; select invite_preview('00000000000000000000000000000000') p; reset role;`],
  ['p3: anon cannot redeem (expect ERR)', `set role anon; select redeem_invite(${ctx('t1')}); reset role;`],
  ['p3: F plays first while pending', `${battleSet('p3-f', 20, 'b1', F)} select ${outbox('set_submitted', G, 'b1')} n;`],
  ['p3: users cannot claim notifications (expect ERR)', `${as(F)} select * from claim_notifications(10); reset role;`],
  ['p3: users cannot read the outbox (expect ERR)', `${as(F)} select count(*) from private.notification_outbox; reset role;`],
  // claim_notifications skips quiet hours (default 21:00-08:00 local). Turn them off for
  // everyone here so these claims do not depend on the time of day the suite runs.
  ['p3: quiet hours off for claim tests', `insert into notification_prefs (user_id, quiet_start, quiet_end) select id, '00:00', '00:00' from profiles on conflict (user_id) do update set quiet_start = excluded.quiet_start, quiet_end = excluded.quiet_end;`],
  ['p3: claim_notifications returns facts once', `set role service_role; select kind, user_id::text, facts from claim_notifications(100) order by id; select count(*) from claim_notifications(100); reset role;`],
  ['p3: G accepts -> active; creator notified', `${as(G)} update challenge_participants set status='accepted' where challenge_id=${ctx('b1')}::uuid and user_id='${G}'; reset role; select status from challenges where id=${ctx('b1')}::uuid; select ${outbox('invite_accepted', F, 'b1')} n;`],
  ['p3: G plays; battle stays open while the link is usable', `${battleSet('p3-g', 15, 'b1', G)} select finalize_challenges(); select status from challenges where id=${ctx('b1')}::uuid;`],
  ['p3: H redeems the link (becomes F friend), idempotent', `${as(H)} select redeem_invite(${ctx('t1')})::text = ${ctx('b1')} same; select redeem_invite(${ctx('t1')})::text = ${ctx('b1')} again; reset role; select status, invite_link_token is not null via_link, invited_by::text from challenge_participants where challenge_id=${ctx('b1')}::uuid and user_id='${H}'; select status from friendships where user_low=least('${F}'::uuid,'${H}'::uuid) and user_high=greatest('${F}'::uuid,'${H}'::uuid); select ${outbox('invite_accepted', F, 'b1')} n;`],
  ['p3: F revokes the link', `${as(F)} select revoke_invite_link(${ctx('t1')}); reset role; set role anon; select invite_preview(${ctx('t1')})->>'status' s; reset role;`],
  ['p3: C cannot redeem a revoked link (expect ERR)', `${as(C)} select redeem_invite(${ctx('t1')}); reset role;`],
  ['p3: H plays -> everyone done -> completed and locked', `${battleSet('p3-h', 25, 'b1', H)} select finalize_challenges(); select status from challenges where id=${ctx('b1')}::uuid; select user_id::text u, rank, is_winner, valid_reps from challenge_results where challenge_id=${ctx('b1')}::uuid order by rank; select ${outbox('challenge_result', F, 'b1')} + ${outbox('challenge_result', G, 'b1')} + ${outbox('challenge_result', H, 'b1')} n;`],
  // claim_notifications skips quiet hours (default 21:00-08:00 local). Turn them off for
  // everyone here so these claims do not depend on the time of day the suite runs.
  ['p3: quiet hours off for result claims', `insert into notification_prefs (user_id, quiet_start, quiet_end) select id, '00:00', '00:00' from profiles on conflict (user_id) do update set quiet_start = excluded.quiet_start, quiet_end = excluded.quiet_end;`],
  ['p3: result facts', `set role service_role; select kind, user_id::text, facts from claim_notifications(100) where kind='challenge_result' order by user_id; reset role;`],
  ['p3: my_challenges detail for G', `${as(G)} select my_challenges(${ctx('b1')}::uuid) b; select jsonb_array_length(my_challenges()) n; reset role;`],
  ['p3: C does not see the battle', `${as(C)} select my_challenges(${ctx('b1')}::uuid) b; reset role;`],
  ['p3: friend_challenge_record (results only)', `${as(F)} select friend_challenge_record('${G}') r; reset role;`],
  ['p3: battle waits for open in-app invites', `${as(F)} ${create('b2', { kind: 'best_set', durationS: 60 }, [G, H])} reset role; ${battleSet('p3-f2', 10, 'b2', F)} ${as(G)} update challenge_participants set status='accepted' where challenge_id=${ctx('b2')}::uuid and user_id='${G}'; reset role; ${battleSet('p3-g2', 12, 'b2', G, [0.14, 0.25, 0.30])} select finalize_challenges(); select status from challenges where id=${ctx('b2')}::uuid; ${as(H)} update challenge_participants set status='declined' where challenge_id=${ctx('b2')}::uuid and user_id='${H}'; reset role; select finalize_challenges(); select status from challenges where id=${ctx('b2')}::uuid; select ${outbox('invite_declined', F, 'b2')} n;`],
  ['p3: challenges count Full AND Good reps, never Shallow (= set_metrics.good_or_better_reps)', `select m.full_reps, m.good_reps, m.shallow_reps, m.implausible_reps, m.good_or_better_reps, r.valid_reps from set_metrics m join sets s on s.id = m.set_id join challenge_results r on r.challenge_id = s.challenge_id and r.user_id = s.user_id where s.client_set_id = 'p3-g2'; select good_or_better_reps, full_reps, good_reps from set_metrics m join sets s on s.id = m.set_id where s.client_set_id = 'p3-h';`],
  ['p3: all invitees declined but a link is open -> stays pending', `${as(F)} ${create('b3', { kind: 'best_set', inviteLink: true }, [G], 't3')} reset role; ${as(G)} update challenge_participants set status='declined' where challenge_id=${ctx('b3')}::uuid and user_id='${G}'; reset role; select status from challenges where id=${ctx('b3')}::uuid;`],
  ['p3: creator cancels -> invitees notified', `${as(F)} select cancel_challenge(${ctx('b3')}::uuid); reset role; select status from challenges where id=${ctx('b3')}::uuid; set role anon; select invite_preview(${ctx('t3')})->>'status' s; reset role;`],
  ['p3: reminders 2 h before the deadline, once', `insert into challenges(id,created_by,mode,kind,metric,invite_expires_at,ends_at,created_at) values ('99999999-9999-4999-8999-999999999999','${F}','async','best_set','rep_count',now()+interval '1 hour',now()+interval '1 hour',now()-interval '23 hours'); insert into challenge_participants(challenge_id,user_id,invited_by) values ('99999999-9999-4999-8999-999999999999','${G}','${F}'); select finalize_challenges(); select finalize_challenges(); select count(*) from private.notification_outbox where kind='challenge_reminder' and challenge_id='99999999-9999-4999-8999-999999999999';`],
  ['p3: blocking declines open invites between the two', `${as(F)} ${create('b5', { kind: 'best_set' }, [G])} reset role; ${as(G)} select block_user('${F}'); reset role; select status from challenge_participants where challenge_id=${ctx('b5')}::uuid and user_id='${G}'; select status from challenges where id=${ctx('b5')}::uuid; ${as(F)} select count(*) from my_friends() where username='gina'; reset role;`],
  ['p3: settings: async battle defaults readable by anon', `set role anon; select value->>'deadline_hours' h, value->'timed_durations_s' t from app_settings where key='async_battle_defaults'; select value->>'reminder_hours_before' r from app_settings where key='notifications'; reset role;`],
  ['p3: users cannot register the notify url (expect ERR)', `${as(F)} select register_notify_url('https://evil.example/x'); reset role;`],
  ['p3: service role registers the notify url', `set role service_role; select register_notify_url('https://example.supabase.co/functions/v1/notify'); reset role; select value from private.server_config where key='notify_url';`],
);
Object.assign(checks, {
  'p3: F requests G by username (any case)': (r) => ok(r[0][0].r === 'pending' && r[1][0].again === 'pending' && r[2][0].n === 1, 'request ' + JSON.stringify(r)),
  'p3: G requesting back accepts': (r) => ok(r[0][0].r === 'accepted' && r[1][0].n === 1, 'auto-accept'),
  'p3: my_friends + search_users': (r) => {
    ok(r[0].length === 1 && r[0][0].username === 'gina' && r[0][0].relation === 'friend', 'my_friends ' + JSON.stringify(r[0]));
    ok(r[1].length === 1 && r[1][0].relation === 'friend', 'search gi');
    ok(r[2][0].count === 0, 'short query');
    ok(r[3].length === 1 && r[3][0].username === 'hank' && r[3][0].relation === 'none', 'search ha');
    ok(r[4][0].count === 0, 'wildcards escaped');
  },
  'p3: H blocks F: F cannot find H or see the block': (r) => (r = r.slice(-3), ok(r[0][0].count === 0 && r[1][0].count === 0 && r[2][0].relation === 'blocked', 'block ' + JSON.stringify(r))),
  'p3: only the blocker can unblock': (r) => (r = r.filter((x) => x[0] && 'count' in x[0]), ok(r[0][0].count === 1 && r[1][0].count === 0, 'unblock ' + JSON.stringify(r))),
  'p3: F creates a max-reps battle with G + an invite link': (r) => {
    const b = r[0][0];
    ok(b.status === 'pending' && b.max_participants === 8 && b.attempts_allowed === 1 && b.deadline_ok && b.parts === 2, 'battle ' + JSON.stringify(b));
    ok(r[1][0].n === 1, 'invite push');
  },
  'p3: anon previews the invite link': (r) => {
    const p = r[0][0].p;
    ok(p.status === 'ok' && p.creator.username === 'fred' && p.challenge.kind === 'best_set' && p.scores.length === 0, 'preview ' + JSON.stringify(p));
    ok(r[1][0].p.status === 'not_found', 'unknown token');
  },
  'p3: F plays first while pending': (r) => ok(r[r.length - 1][0].n === 1, 'set push to invitee'),
  'p3: claim_notifications returns facts once': (r) => {
    const rows = r[0];
    const kinds = rows.map((x) => x.kind).sort().join(',');
    ok(kinds === 'challenge_invite,friend_accepted,friend_request,set_submitted', 'kinds ' + kinds);
    const inv = rows.find((x) => x.kind === 'challenge_invite');
    ok(inv.user_id === G && inv.facts.actor.username === 'fred' && inv.facts.leader.validReps === 20 && inv.facts.timeZone === 'America/New_York', 'invite facts ' + JSON.stringify(inv.facts));
    const sub = rows.find((x) => x.kind === 'set_submitted');
    ok(sub.facts.actorScore.validReps === 20 && sub.facts.challenge.kind === 'best_set' && sub.facts.challenge.mySetDone === false, 'set facts ' + JSON.stringify(sub.facts));
    ok(r[1][0].count === 0, 'claimed twice');
  },
  'p3: G accepts -> active; creator notified': (r) => ok(r[0][0].status === 'active' && r[1][0].n === 1, 'accept'),
  'p3: G plays; battle stays open while the link is usable': (r) => ok(r[r.length - 1][0].status === 'active', 'finished too early'),
  'p3: H redeems the link (becomes F friend), idempotent': (r) => {
    ok(r[0][0].same && r[1][0].again, 'redeem id');
    ok(r[2][0].status === 'accepted' && r[2][0].via_link && r[2][0].invited_by === F, 'participant ' + JSON.stringify(r[2]));
    ok(r[3][0].status === 'accepted', 'friendship');
    ok(r[4][0].n === 2, 'creator pushes');
  },
  'p3: F revokes the link': (r) => ok(r[r.length - 1][0].s === 'revoked', 'revoked'),
  'p3: H plays -> everyone done -> completed and locked': (r) => {
    const n = r.length;
    ok(r[n - 3][0].status === 'completed', 'status ' + JSON.stringify(r));
    const res = r[n - 2];
    ok(res.length === 3 && res[0].u === H && res[0].is_winner && res[0].valid_reps === 25 && res[2].u === G, 'results ' + JSON.stringify(res));
    ok(r[n - 1][0].n === 3, 'result pushes');
  },
  'p3: result facts': (r) => {
    const byUser = Object.fromEntries(r[0].map((x) => [x.user_id, x.facts.result]));
    ok(byUser[H].isWinner && byUser[H].rank === 1 && byUser[H].players === 3 && !byUser[H].draw, 'winner ' + JSON.stringify(byUser[H]));
    ok(byUser[G].rank === 3 && byUser[G].top.length === 2 && byUser[G].top[0].username === 'hank', 'loser ' + JSON.stringify(byUser[G]));
  },
  'p3: my_challenges detail for G': (r) => {
    const b = r[0][0].b[0];
    ok(b.locked === true && b.status === 'completed' && b.participants.length === 3, 'detail ' + JSON.stringify(b));
    const me = b.participants.find((p) => p.isMe);
    ok(me.username === 'gina' && me.rank === 3 && me.validReps === 15 && me.attemptsUsed === 1, 'me ' + JSON.stringify(me));
    ok(b.inviteLinks.length === 0, 'links hidden from non-creator');
    ok(r[1][0].n >= 1, 'list');
  },
  'p3: C does not see the battle': (r) => ok(r[0][0].b.length === 0, 'RLS leak'),
  'p3: friend_challenge_record (results only)': (r) => {
    const x = r[0][0].r;
    ok(x.played === 1 && x.lost === 1 && x.won === 0 && x.recent.length === 1 && x.recent[0].me.rank === 2 && x.recent[0].them.rank === 3, 'record ' + JSON.stringify(x));
  },
  'p3: battle waits for open in-app invites': (r) => {
    const n = r.length;
    ok(r[n - 4][0].status === 'active', 'finished while H still invited ' + JSON.stringify(r));
    ok(r[n - 2][0].status === 'completed', 'not completed after decline');
    ok(r[n - 1][0].n === 1, 'decline push');
  },
  'p3: challenges count Full AND Good reps, never Shallow (= set_metrics.good_or_better_reps)': (r) => {
    const x = r[0][0];
    ok(x.full_reps === 4 && x.good_reps === 4 && x.shallow_reps === 4 && x.implausible_reps === 0, 'buckets ' + JSON.stringify(x));
    ok(x.good_or_better_reps === 8 && x.valid_reps === 8, 'battle must count full + good ' + JSON.stringify(x));
    const y = r[1][0];
    ok(y.full_reps === 25 && y.good_reps === 0 && y.good_or_better_reps === 25, 'all-full set ' + JSON.stringify(y));
  },
  'p3: all invitees declined but a link is open -> stays pending': (r) => ok(r[0][0].status === 'pending', 'cancelled despite link'),
  'p3: creator cancels -> invitees notified': (r) => (r = r.slice(-2), ok(r[0][0].status === 'cancelled' && r[1][0].s === 'closed', 'cancel ' + JSON.stringify(r))),
  'p3: reminders 2 h before the deadline, once': (r) => ok(r[r.length - 1][0].count === 2, 'reminders ' + JSON.stringify(r[r.length - 1])),
  'p3: blocking declines open invites between the two': (r) => (r = r.slice(-3), ok(r[0][0].status === 'declined' && r[1][0].status === 'cancelled' && r[2][0].count === 0, 'block ' + JSON.stringify(r))),
  'p3: settings: async battle defaults readable by anon': (r) => ok(r[0][0].h === '24' && JSON.stringify(r[0][0].t) === '[60,120]' && r[1][0].r === '2', 'settings'),
  'p3: service role registers the notify url': (r) => ok(r[r.length - 1][0].value === 'https://example.supabase.co/functions/v1/notify', 'url'),
});

const link = (id, n, k, user, opts = {}) =>
  `select set_config('request.jwt.claim.sub','',false); set role service_role; select public.submit_set(${q(rec(id, n, opts.period ?? 1500, opts.bottoms ?? [0.15], opts))} || jsonb_build_object('challengeId', ${ctx(k)}, 'userId', '${user}', 'linkFinishedSet', true)) is not null; reset role;`;
const solo = (id, n, user, opts = {}) =>
  `${as(user)} select public.submit_set(${q(rec(id, n, opts.period ?? 1500, opts.bottoms ?? [0.15], opts))}) is not null; reset role;`;

steps.push(
  ['claim: defaults include the recency window and multi-day options', `select value->>'claim_set_max_age_s' age, value->>'multi_day_window_days' w, value->>'deadline_hours' h, value->'deadline_options_hours' opts from app_settings where key='async_battle_defaults';`],
  ['claim: A uploads the set he just finished', solo('claim-solo', 10, A)],
  ['claim: A opens a max-reps battle', `${as(A)} ${create('cmax', { kind: 'best_set', deadlineHours: 24 }, [B])} reset role;`],
  ['claim: resubmitting without linkFinishedSet does not attach it (expect ERR)', `select set_config('request.jwt.claim.sub','',false); set role service_role; select public.submit_set(${q(rec('claim-solo', 10, 1500, [0.15]))} || jsonb_build_object('challengeId', ${ctx('cmax')}, 'userId', '${A}')); reset role;`],
  ['claim: the set is still solo', `select challenge_id is null solo from sets where client_set_id='claim-solo';`],
  ['claim: linking it counts as A attempt and tells B', `${link('claim-solo', 10, 'cmax', A)} select (challenge_id::text = ${ctx('cmax')}) as linked from sets where client_set_id='claim-solo'; select valid_reps, attempts_used from challenge_standings where challenge_id=${ctx('cmax')}::uuid and user_id='${A}'; select count(*) n from private.notification_outbox where kind='set_submitted' and challenge_id=${ctx('cmax')}::uuid and user_id='${B}';`],
  ['claim: linking again is idempotent', `${link('claim-solo', 10, 'cmax', A)} select count(*) n from sets where client_set_id='claim-solo';`],
  ['claim: a second recent set is uploaded', solo('claim-extra', 4, A)],
  ['claim: a second set exceeds attempts_allowed (expect ERR)', link('claim-extra', 4, 'cmax', A)],
  ['claim: another max-reps battle', `${as(A)} ${create('cmax2', { kind: 'best_set', deadlineHours: 24 }, [B])} reset role;`],
  ['claim: cannot move a set into another battle (expect ERR)', link('claim-solo', 10, 'cmax2', A)],
  ['claim: an old set is uploaded', `${solo('claim-old', 6, A, { start: Date.now() - 3 * 3600 * 1000 })} ${as(A)} ${create('cold', { kind: 'best_set', deadlineHours: 24 }, [B])} reset role;`],
  ['claim: an old set is refused (expect ERR)', link('claim-old', 6, 'cold', A, { start: Date.now() - 3 * 3600 * 1000 })],
  ['claim: the old set stayed solo', `select challenge_id is null solo from sets where client_set_id='claim-old';`],
  ['claim: a raw update of an old set is refused too (expect ERR)', `set role service_role; update sets set challenge_id=${ctx('cold')}::uuid where client_set_id='claim-old'; reset role;`],
  ['claim: A cannot link through the table or the RPC (expect ERR)', `${as(A)} update sets set challenge_id=${ctx('cold')}::uuid where client_set_id='claim-old'; reset role;`],
  ['claim: untimed set and a timed battle', `${solo('claim-untimed', 8, A)} ${as(A)} ${create('ctimed', { kind: 'best_set', durationS: 60, deadlineHours: 24 }, [B])} reset role;`],
  ['claim: untimed set cannot fill a timed battle (expect ERR)', link('claim-untimed', 8, 'ctimed', A)],
  ['claim: a 60 s set becomes the attempt only for a 60 s battle', `${solo('claim-t60', 10, A, { period: 8000, extra: { timerDurationS: 60 } })} ${as(A)} ${create('ct60', { kind: 'best_set', durationS: 60, deadlineHours: 24 }, [B])} reset role; ${link('claim-t60', 10, 'ct60', A, { period: 8000, extra: { timerDurationS: 60 } })} select timer_duration_s, (challenge_id::text = ${ctx('ct60')}) as linked from sets where client_set_id='claim-t60'; select valid_reps from challenge_standings where challenge_id=${ctx('ct60')}::uuid and user_id='${A}';`],
  ['claim: a 60 s set and a 120 s battle', `${as(A)} ${create('ct120', { kind: 'best_set', durationS: 120, deadlineHours: 24 }, [B])} reset role; ${solo('claim-t60b', 4, A, { extra: { timerDurationS: 60 } })}`],
  ['claim: that 60 s set does not fit a 120 s battle (expect ERR)', link('claim-t60b', 4, 'ct120', A, { extra: { timerDurationS: 60 } })],
  ['claim: streak and team are rejected (expect ERR)', `${as(A)} select create_challenge(${q({ kind: 'streak', friendIds: [B] })}); reset role;`],
  ['claim: a total counts solo sets in the window and does not link them', `${as(A)} ${create('cmd', { kind: 'total', window: 'week' }, [B])} reset role; select kind::text kind, window_unit::text window_unit, duration_days, attempts_allowed is null no_cap, metric is null no_metric, starts_at is not null started from challenges where id=${ctx('cmd')}::uuid; ${as(B)} update challenge_participants set status='accepted' where challenge_id=${ctx('cmd')}::uuid and user_id='${B}'; reset role; select coalesce(valid_reps,0) before_reps, coalesce(attempts_used,0) before_attempts from challenge_standings where challenge_id=${ctx('cmd')}::uuid and user_id='${A}'; ${solo('claim-md1', 10, A)} ${solo('claim-md2', 10, A)} select valid_reps, attempts_used, metric_value from challenge_standings where challenge_id=${ctx('cmd')}::uuid and user_id='${A}'; select challenge_id is null solo from sets where client_set_id='claim-md1'; ${as(B)} select count(*) n from sets where client_set_id='claim-md1'; reset role;`],
  ['claim: shallow reps still do not count', `${as(A)} ${create('cshallow', { kind: 'best_set', deadlineHours: 24 }, [B])} reset role; ${solo('claim-shallow', 4, A, { bottoms: [0.15, 0.30] })} ${link('claim-shallow', 4, 'cshallow', A, { bottoms: [0.15, 0.30] })} select valid_reps from challenge_standings where challenge_id=${ctx('cshallow')}::uuid and user_id='${A}';`],
  ['claim: a legacy set is uploaded', `${as(A)} select public.submit_set(${q({ id: 'claim-legacy', startedAt: Date.now() - 60000, endedAt: Date.now() - 1000, reps: [{ index: 1, timestamp: Date.now() - 30000, quality: 'good', source: 'proximity', bottomDistance: null, topDistance: null, faceLostAtBottom: false }], calibratedTopDistance: null, depthTracking: false })}) is not null; reset role; ${as(A)} ${create('cleg', { kind: 'best_set', deadlineHours: 24 }, [B])} reset role;`],
  ['claim: a legacy set cannot be scored (expect ERR)', `select set_config('request.jwt.claim.sub','',false); set role service_role; select public.submit_set(jsonb_build_object('id','claim-legacy','challengeId', ${ctx('cleg')}, 'userId','${A}','linkFinishedSet', true)); reset role;`],
  ['claim: a live battle and a recent solo set', `insert into challenges(id,created_by,mode,kind,metric,invite_expires_at) values ('88888888-8888-4888-8888-888888888888','${A}','live','best_set','rep_count',now()+interval '10 minutes'); insert into test_ctx(k,v) values ('clive','88888888-8888-4888-8888-888888888888') on conflict (k) do update set v=excluded.v; ${solo('claim-live', 4, A)}`],
  ['claim: live challenges cannot use a finished set (expect ERR)', link('claim-live', 4, 'clive', A)],
  ['claim: a set not yet uploaded is inserted under the same rules', `${as(A)} ${create('cfresh', { kind: 'best_set', deadlineHours: 24 }, [B])} reset role; ${link('claim-fresh', 5, 'cfresh', A)} select (challenge_id::text = ${ctx('cfresh')}) as linked from sets where client_set_id='claim-fresh'; select valid_reps from challenge_standings where challenge_id=${ctx('cfresh')}::uuid and user_id='${A}';`],
  ['claim: a battle for an old fresh set', `${as(A)} ${create('cfresh-old', { kind: 'best_set', deadlineHours: 24 }, [B])} reset role;`],
  ['claim: fresh insert of an old set is refused (expect ERR)', link('claim-fresh-old', 4, 'cfresh-old', A, { start: Date.now() - 3 * 3600 * 1000 })],
  ['claim: the refused fresh set was not stored', `select count(*) n from sets where client_set_id='claim-fresh-old';`],
  ['claim: shortening the window is what the server enforces', `update app_settings set value = jsonb_set(value, '{claim_set_max_age_s}', '60') where key='async_battle_defaults';`],
  ['claim: a set from a few minutes ago', `${solo('claim-age', 4, A, { start: Date.now() - 3 * 60 * 1000 })} ${as(A)} ${create('cage', { kind: 'best_set', deadlineHours: 24 }, [B])} reset role;`],
  ['claim: a set from a few minutes ago is now too old (expect ERR)', link('claim-age', 4, 'cage', A, { start: Date.now() - 3 * 60 * 1000 })],
  ['claim: restore the default window', `update app_settings set value = jsonb_set(value, '{claim_set_max_age_s}', '1800') where key='async_battle_defaults'; select value->>'claim_set_max_age_s' age from app_settings where key='async_battle_defaults';`],
);
Object.assign(checks, {
  'claim: defaults include the recency window and multi-day options': (r) => ok(r[0][0].age === '1800' && r[0][0].w === '7' && r[0][0].h === '24' && JSON.stringify(r[0][0].opts) === '[24,72,168]', 'defaults ' + JSON.stringify(r[0])),
  'claim: the set is still solo': (r) => ok(r[0][0].solo === true, 'linked without the flag'),
  'claim: linking it counts as A attempt and tells B': (r) => {
    const linked = r.find((x) => x[0] && 'linked' in x[0])[0];
    const score = r.find((x) => x[0] && 'valid_reps' in x[0])[0];
    const note = r.find((x) => x[0] && 'n' in x[0])[0];
    ok(linked.linked === true, 'not linked ' + JSON.stringify(r));
    ok(Number(score.valid_reps) === 10 && Number(score.attempts_used) === 1, 'score ' + JSON.stringify(score));
    ok(Number(note.n) === 1, 'notify ' + JSON.stringify(note));
  },
  'claim: linking again is idempotent': (r) => ok(Number(r[r.length - 1][0].n) === 1, 'duplicated'),
  'claim: the old set stayed solo': (r) => ok(r[0][0].solo === true, 'old set linked'),
  'claim: a 60 s set becomes the attempt only for a 60 s battle': (r) => {
    const row = r[r.length - 2][0];
    ok(Number(row.timer_duration_s) === 60 && row.linked === true, 'timer ' + JSON.stringify(row));
    ok(Number(r[r.length - 1][0].valid_reps) === 7, 'timed window ' + JSON.stringify(r[r.length - 1]));
  },
  'claim: a total counts solo sets in the window and does not link them': (r) => {
    const meta = r.find((x) => x[0] && 'kind' in x[0] && 'window_unit' in x[0])[0];
    ok(meta.kind === 'total' && meta.window_unit == null && Number(meta.duration_days) === 7 && meta.no_cap === true && meta.no_metric === true && meta.started === true, 'window ' + JSON.stringify(meta));
    const before = r.find((x) => x[0] && 'before_reps' in x[0])[0];
    const score = r.find((x) => x[0] && 'metric_value' in x[0])[0];
    ok(Number(score.valid_reps) - Number(before.before_reps) === 20 && Number(score.attempts_used) - Number(before.before_attempts) === 2 && Number(score.metric_value) === Number(score.valid_reps), 'total ' + JSON.stringify({ before, score }));
    const soloRow = r.find((x) => x[0] && 'solo' in x[0])[0];
    ok(soloRow.solo === true, 'linked ' + JSON.stringify(soloRow));
    const leak = r[r.length - 1][0];
    ok(Number(leak.n) === 0, 'solo sets visible ' + JSON.stringify(leak));
  },
  'claim: shallow reps still do not count': (r) => ok(Number(r[r.length - 1][0].valid_reps) === 2, 'shallow ' + JSON.stringify(r[r.length - 1])),
  'claim: a set not yet uploaded is inserted under the same rules': (r) => {
    ok(r[r.length - 2][0].linked === true, 'fresh not linked');
    ok(Number(r[r.length - 1][0].valid_reps) === 5, 'fresh score ' + JSON.stringify(r[r.length - 1]));
  },
  'claim: the refused fresh set was not stored': (r) => ok(Number(r[0][0].n) === 0, 'old fresh stored'),
  'claim: restore the default window': (r) => ok(r[r.length - 1][0].age === '1800', 'age not restored'),
});

const P = 'abababab-abab-4aba-8aba-abababababab';
const Q = 'cdcdcdcd-cdcd-4cdc-8cdc-cdcdcdcdcdcd';
const isoDate = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const progressDoc = (r) => {
  const row = r.map((set) => set[0]).reverse().find((x) => x && x.my_progress != null);
  const raw = row.my_progress;
  return typeof raw === 'string' ? JSON.parse(raw) : raw;
};
steps.push(
  ['progress: programs are readable by anon', `set role anon; select count(*)::int as n from programs; select count(*)::int as n from program_segments; reset role;`],
  ['progress: anon cannot insert a program (expect ERR)', `set role anon; insert into programs (id, name, summary, completion_rule, maintains_after, sort_order) values ('nope','x','x','finish_schedule',false,9); reset role;`],
  ['progress: seed matches the three ramps', `select id, completion_rule, completion_set_reps, maintains_after, (select jsonb_agg(jsonb_build_object('from', day_from, 'to', day_to, 'target', daily_target, 'rest', rest_weekday, 'marker', set_marker) order by segment_index) from program_segments s where s.program_id = p.id) as segs from programs p where active order by sort_order;`],
  ['progress: an omitted zone is the profile zone, and the set stays on that date', `${as(D)} select submit_set(${q(rec('zone-ny', 3, 1500, [0.15], { start: Date.parse('2026-11-01T22:00:00.000Z') }))}) is not null; reset role; select recorded_time_zone as zone, (started_at at time zone recorded_time_zone)::date as local_date from sets where client_set_id='zone-ny';`],
  ['progress: an explicit zone is stored', `${as(D)} select submit_set(${q({ ...rec('zone-tokyo', 2, 1500, [0.15]), timeZone: 'Asia/Tokyo' })}) is not null; reset role; select recorded_time_zone as zone from sets where client_set_id='zone-tokyo';`],
  ['progress: an unknown zone is rejected (expect ERR)', `${as(D)} select submit_set(${q({ ...rec('zone-bad', 2, 1500, [0.15]), timeZone: 'Not/AZone' })}); reset role;`],
  ['progress: a client cannot write an enrollment (expect ERR)', `${as(D)} insert into goal_enrollments (user_id, custom_daily_reps, started_on, recorded_time_zone) values ('${D}', 30, current_date, 'UTC'); reset role;`],
  ['progress: switching today rewrites the open row', `${as(D)} select enroll_goal('{"customDailyReps":30}')->>'customDailyReps' as custom; select enroll_goal('{"programId":"first_20"}')->>'programId' as program; select count(*)::int as n from goal_enrollments where user_id='${D}'; reset role;`],
  ['progress: a custom goal outside the settings is rejected (expect ERR)', `${as(D)} select enroll_goal('{"customDailyReps":4}'); reset role;`],
  ['progress: switching on a later day closes yesterday', `update goal_enrollments set started_on = (now() at time zone (select time_zone from profiles where id='${D}'))::date - 1 where user_id='${D}' and ended_on is null; ${as(D)} select enroll_goal('{"programId":"fifty_a_day"}')->>'programId' as program; select count(*)::int as n, (select ended_on from goal_enrollments where user_id='${D}' and program_id='first_20') as closed, (now() at time zone (select time_zone from profiles where id='${D}'))::date as today from goal_enrollments where user_id='${D}'; reset role;`],
  ['progress: someone else cannot read the goal', `${as(B)} select count(*)::int as n from goal_enrollments; reset role;`],
  ['progress: anon cannot call my_progress (expect ERR)', `set role anon; select my_progress(); reset role;`],
  ['progress: setup P', `insert into auth.users values ('${P}'); ${as(P)} insert into profiles(id, username, time_zone) values ('${P}', 'pat', 'UTC'); select enroll_goal('{"customDailyReps":10}')->>'customDailyReps' as custom; reset role; update goal_enrollments set started_on = (now() at time zone 'UTC')::date - 80 where user_id='${P}' and ended_on is null;`],
  ['progress: a late set counts in the total and not the streak', `${as(P)} select submit_set(${q(rec('p-late', 40, 1500, [0.15], { start: Date.now() - 70 * 86400000 }))}) is not null; select my_progress() as my_progress; reset role;`],
  ['progress: today on a second call is the same ring', `${as(P)} select submit_set(${q(rec('p-today', 10, 1500, [0.15]))}) is not null; select my_progress() as my_progress; reset role;`],
  ['progress: another user does not see those totals', `${as(B)} select count(*)::int as n from daily_totals where user_id='${P}'; reset role;`],
  ['progress: twenty counted reps completes First 20', `insert into auth.users values ('${Q}'); ${as(Q)} insert into profiles(id, username, time_zone) values ('${Q}', 'quinn', 'UTC'); select submit_set(${q(rec('q-twenty', 20, 1500, [0.15]))}) is not null; select enroll_goal('{"programId":"first_20"}')->>'programId' as program; select my_progress() as my_progress; reset role;`],
);
Object.assign(checks, {
  'progress: programs are readable by anon': (r) => ok(Number(r[0][0].n) === 3 && Number(r[1][0].n) === 12, 'seed counts ' + JSON.stringify(r)),
  'progress: seed matches the three ramps': (r) => {
    const rows = r[0].map((row) => ({ ...row, segs: typeof row.segs === 'string' ? JSON.parse(row.segs) : row.segs }));
    const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
    const seg = (row) => row.segs.map((s) => ({ from: Number(s.from), to: Number(s.to), target: Number(s.target), rest: s.rest == null ? null : Number(s.rest), marker: s.marker == null ? null : Number(s.marker) }));
    ok(byId.first_20.completion_rule === 'single_set' && Number(byId.first_20.completion_set_reps) === 20 && byId.first_20.maintains_after === true, 'first 20');
    ok(JSON.stringify(seg(byId.first_20)) === JSON.stringify([
      { from: 1, to: 7, target: 10, rest: 7, marker: 5 },
      { from: 8, to: 14, target: 15, rest: 7, marker: 10 },
      { from: 15, to: 21, target: 20, rest: 7, marker: 15 },
      { from: 22, to: 28, target: 25, rest: 7, marker: 20 },
    ]), 'first 20 ramp ' + JSON.stringify(seg(byId.first_20)));
    ok(byId.fifty_a_day.completion_rule === 'finish_schedule' && byId.fifty_a_day.maintains_after === true, 'fifty');
    ok(JSON.stringify(seg(byId.fifty_a_day)) === JSON.stringify([
      { from: 1, to: 7, target: 20, rest: null, marker: null },
      { from: 8, to: 14, target: 30, rest: null, marker: null },
      { from: 15, to: 21, target: 40, rest: null, marker: null },
      { from: 22, to: 28, target: 50, rest: null, marker: null },
    ]), 'fifty ramp');
    ok(byId.hundred_in_30.completion_rule === 'finish_schedule', 'hundred');
    ok(JSON.stringify(seg(byId.hundred_in_30)) === JSON.stringify([
      { from: 1, to: 7, target: 40, rest: null, marker: null },
      { from: 8, to: 14, target: 55, rest: null, marker: null },
      { from: 15, to: 21, target: 70, rest: null, marker: null },
      { from: 22, to: 30, target: 100, rest: null, marker: null },
    ]), 'hundred ramp');
  },
  'progress: an omitted zone is the profile zone, and the set stays on that date': (r) => {
    const row = r[r.length - 1][0];
    ok(row.zone === 'Europe/Paris' && isoDate(row.local_date) === '2026-11-01', 'zone ' + JSON.stringify(row));
  },
  'progress: an explicit zone is stored': (r) => ok(r[r.length - 1][0].zone === 'Asia/Tokyo', 'tokyo'),
  'progress: switching today rewrites the open row': (r) => {
    ok(Number(r[0][0].custom) === 30 && r[1][0].program === 'first_20' && Number(r[2][0].n) === 1, 'switch ' + JSON.stringify(r));
  },
  'progress: switching on a later day closes yesterday': (r) => {
    const row = r[r.length - 1][0];
    // ended_on is today in the profile zone (D was set to Europe/Paris earlier in the suite).
    // Compare against the same SQL expression, not JS America/New_York: after late afternoon
    // ET those calendar dates differ, and isoDate() is UTC, which made this case flake.
    ok(r[0][0].program === 'fifty_a_day' && Number(row.n) === 2 && isoDate(row.closed) === isoDate(row.today), 'close ' + JSON.stringify(r));
  },
  'progress: someone else cannot read the goal': (r) => ok(Number(r[0][0].n) === 0, 'goal leak'),
  'progress: a late set counts in the total and not the streak': (r) => {
    const d = progressDoc(r);
    ok(Number(d.lifetimeReps) === 40 && Number(d.longestStreak) === 0 && Number(d.currentStreak) === 0, 'late ' + JSON.stringify({ life: d.lifetimeReps, longest: d.longestStreak, current: d.currentStreak }));
    ok(Number(d.records.bestSet.reps) === 40 && Number(d.badges[0].remaining) === 960, 'records ' + JSON.stringify(d.records.bestSet));
  },
  'progress: today on a second call is the same ring': (r) => {
    const d = progressDoc(r);
    ok(Number(d.todayReps) === 10 && d.goalMet === true && Number(d.target) === 10 && d.rest === false, 'ring ' + JSON.stringify({ reps: d.todayReps, met: d.goalMet, target: d.target }));
    ok(Number(d.currentStreak) === 1 && Number(d.longestStreak) === 1 && Number(d.lifetimeReps) === 50, 'streak ' + JSON.stringify({ current: d.currentStreak, longest: d.longestStreak, life: d.lifetimeReps }));
    ok(d.charts.day.length === 14 && d.charts.week.length === 12 && d.charts.month.length === 12, 'charts');
    ok(Number(d.charts.day[13].reps) === 10 && d.program.detail === '10 a day', 'today bar ' + d.program.detail);
    ok(Number(d.badges[0].remaining) === 950 && d.badges[0].earnedOn == null, 'badge');
    ok(d.sets.length === 2, 'sets for the other phone');
  },
  'progress: another user does not see those totals': (r) => ok(Number(r[0][0].n) === 0, 'totals leak'),
  'progress: twenty counted reps completes First 20': (r) => {
    const d = progressDoc(r);
    ok(d.program.status === 'complete' && d.program.detail === 'Complete' && d.program.name === 'First 20 in a row', 'complete ' + JSON.stringify(d.program));
  },
});

const LA = 'd1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1';
const LB = 'd2d2d2d2-d2d2-42d2-82d2-d2d2d2d2d2d2';
const LC = 'd3d3d3d3-d3d3-43d3-83d3-d3d3d3d3d3d3';
const LX = 'd4d4d4d4-d4d4-44d4-84d4-d4d4d4d4d4d4';

function utcStamp(weeksAgo, isoWeekday) {
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 15, 0, 0));
  const iso = today.getUTCDay() === 0 ? 7 : today.getUTCDay();
  const t = new Date(today);
  t.setUTCDate(today.getUTCDate() - (iso - 1) - weeksAgo * 7 + (isoWeekday - 1));
  return t.getTime();
}
function todayIso() {
  const day = new Date().getUTCDay();
  return day === 0 ? 7 : day;
}
function leagueSet(user, id, n, weeksAgo, isoWeekday, bottoms = [0.15], offsetMs = 0) {
  const payload = { ...rec(id, n, 1500, bottoms, { start: utcStamp(weeksAgo, isoWeekday) + offsetMs }), timeZone: 'UTC' };
  return `${as(user)} select submit_set(${q(payload)}) is not null; reset role;`;
}
const leagueDoc = (r) => {
  const row = r.map((set) => set[0]).reverse().find((x) => x && x.my_league != null);
  const raw = row.my_league;
  return typeof raw === 'string' ? JSON.parse(raw) : raw;
};
const leagueName = (rows, username) => rows.find((row) => row.username === username);
const monday = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay() === 1;

steps.push(
  ['league: settings publish the grace and the visibility value', `select key, value from app_settings where key in ('upload_grace_s', 'league_improvement_weights', 'friends_visibility') order by key;`],
  ['league: anon cannot call my_league (expect ERR)', `set role anon; select my_league(); reset role;`],
  ['league: a user without a username cannot call it (expect ERR)', `insert into auth.users values ('${LX}'); ${as(LX)} select my_league(); reset role;`],
  ['league: one person has no crown', `insert into auth.users values ('${LA}'),('${LB}'),('${LC}'); ${as(LA)} insert into profiles(id, username, time_zone) values ('${LA}', 'leaguea', 'UTC'); select my_league() as my_league; reset role;`],
  ['league: a zero tie shares the crown and a pending friend stays off', `${as(LB)} insert into profiles(id, username, time_zone) values ('${LB}', 'leagueb', 'UTC'); reset role; ${as(LC)} insert into profiles(id, username, time_zone) values ('${LC}', 'leaguec', 'UTC'); reset role; ${as(LA)} select send_friend_request('leagueb'); reset role; ${as(LB)} select respond_friend_request('${LA}', true); reset role; ${as(LA)} select send_friend_request('leaguec'); reset role; ${as(LB)} select count(*)::int as n from sets where user_id='${LA}' and challenge_id is null; reset role; ${as(LA)} select my_league() as my_league; reset role;`],
  ["league: ranks by this week's total reps only", `
    insert into goal_enrollments (user_id, custom_daily_reps, started_on, recorded_time_zone)
    values ('${LA}', 10, (now() at time zone 'UTC')::date - 100, 'UTC');
    insert into goal_enrollments (user_id, program_id, started_on, recorded_time_zone)
    values ('${LB}', 'first_20', (now() at time zone 'UTC')::date - 100, 'UTC');
    ${leagueSet(LA, 'lg-a-w3', 10, 3, 1)}
    ${leagueSet(LA, 'lg-a-w2', 20, 2, 1)}
    ${leagueSet(LA, 'lg-a-w1a', 100, 1, 1)}
    ${leagueSet(LA, 'lg-a-w1b', 100, 1, 1, [0.15], 200000)}
    ${leagueSet(LA, 'lg-a-now', 50, 0, todayIso())}
    ${leagueSet(LA, 'lg-a-late', 10, 0, todayIso(), [0.15], 200000)}
    ${leagueSet(LA, 'lg-a-shallow', 5, 0, todayIso(), [0.4], 400000)}
    ${leagueSet(LB, 'lg-b-w3', 80, 3, 1)}
    ${leagueSet(LB, 'lg-b-w2', 80, 2, 1)}
    ${[1, 2, 3, 4, 5].map((day) => leagueSet(LB, `lg-b-w1-${day}`, 25, 1, day)).join('\n')}
    ${leagueSet(LB, 'lg-b-now', 80, 0, todayIso())}
    update sets set received_at = started_at + interval '1 minute'
     where client_set_id like 'lg-%' and client_set_id <> 'lg-a-late';
    update sets set received_at = (
      (((started_at at time zone recorded_time_zone)::date
        - (extract(isodow from (started_at at time zone recorded_time_zone)::date)::int - 1) + 7)::timestamp
        at time zone recorded_time_zone) + interval '1 hour')
     where client_set_id = 'lg-a-late';
    ${as(LA)} select (my_progress()->>'lifetimeReps')::int as life, my_league() as my_league; reset role;
  `],
  ['league: removing a friend drops them and the crown', `${as(LA)} select remove_friend('${LB}'); select my_league() as my_league; reset role;`],
);

Object.assign(checks, {
  'league: settings publish the grace and the visibility value': (r) => {
    const decode = (value) => {
      if (typeof value !== 'string') return value;
      try { return JSON.parse(value); } catch { return value; }
    };
    const rows = Object.fromEntries(r[0].map((row) => [row.key, decode(row.value)]));
    ok(rows.friends_visibility === 'league_and_challenge_results', 'visibility ' + JSON.stringify(rows.friends_visibility));
    ok(Number(rows.upload_grace_s) === 900, 'grace ' + JSON.stringify(rows.upload_grace_s));
    ok(!('league_improvement_weights' in rows), 'weights leftover ' + JSON.stringify(rows));
  },
  'league: one person has no crown': (r) => {
    const doc = leagueDoc(r);
    ok(monday(doc.weekStart) && doc.timeZone === 'UTC', 'week ' + JSON.stringify({ start: doc.weekStart, zone: doc.timeZone }));
    const end = new Date(`${doc.weekStart}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 7);
    ok(doc.weekEnd === end.toISOString().slice(0, 10), 'end ' + doc.weekEnd);
    ok(doc.total.length === 1 && Array.isArray(doc.improvement) && doc.improvement.length === 0, 'rows ' + JSON.stringify(doc.improvement));
    ok(doc.total[0].crownedLastWeek === false, 'crown');
    ok(!JSON.stringify(doc).includes('clientSetId'), 'set leak');
  },
  'league: a zero tie shares the crown and a pending friend stays off': (r) => {
    const leak = r.map((set) => set[0]).find((row) => row && Object.prototype.hasOwnProperty.call(row, 'n'));
    ok(leak && Number(leak.n) === 0, 'solo sets leaked ' + JSON.stringify(leak));
    const doc = leagueDoc(r);
    ok(doc.total.length === 2 && Array.isArray(doc.improvement) && doc.improvement.length === 0, 'board ' + JSON.stringify(doc));
    ok(doc.total.every((row) => row.crownedLastWeek && row.reps === 0), 'total crown ' + JSON.stringify(doc.total));
    ok(!JSON.stringify(doc).includes('leaguec'), 'pending ' + JSON.stringify(doc.total));
  },
  "league: ranks by this week's total reps only": (r) => {
    const row = r.map((set) => set[0]).reverse().find((x) => x && x.my_league != null);
    ok(Number(row.life) === 290, 'history kept the late set ' + row.life);
    const doc = leagueDoc(r);
    const totalA = leagueName(doc.total, 'leaguea');
    const totalB = leagueName(doc.total, 'leagueb');
    ok(Number(totalA.reps) === 50 && Number(totalB.reps) === 80, 'reps ' + JSON.stringify({ a: totalA.reps, b: totalB.reps }));
    ok(Number(totalB.rank) === 1 && Number(totalA.rank) === 2, 'total rank');
    ok(totalA.crownedLastWeek === true && totalB.crownedLastWeek === false, 'total crown follows last week');
    ok(Array.isArray(doc.improvement) && doc.improvement.length === 0, 'no improvement board ' + JSON.stringify(doc.improvement));
    ok(!JSON.stringify(doc).includes('lg-'), 'no set ids');
  },
  'league: removing a friend drops them and the crown': (r) => {
    const doc = leagueDoc(r);
    ok(doc.total.length === 1 && doc.total[0].username === 'leaguea', 'left ' + JSON.stringify(doc.total));
    ok(doc.total[0].crownedLastWeek === false && Array.isArray(doc.improvement) && doc.improvement.length === 0, 'crown gone');
    ok(!JSON.stringify(doc).includes('leagueb'), 'still listed');
  },
});

steps.push(
  ['slice5: linking a set onto a total is rejected (expect ERR)', link('claim-md1', 10, 'cmd', A)],
  ['slice5: a short custom window is rejected (expect ERR)', `${as(A)} select create_challenge(${q({ kind: 'total', window: 'custom', customStartsAt: new Date(Date.now() - 60000).toISOString(), customEndsAt: new Date(Date.now() + 20 * 60000).toISOString(), friendIds: [B] })}); reset role;`],
  ['slice5: accepting later pulls earlier sets in; a set outside the window does not', `${as(A)} ${create('cday', { kind: 'total', window: 'custom', customStartsAt: new Date(Date.now() - 3600 * 1000).toISOString(), customEndsAt: new Date(Date.now() + 2 * 3600 * 1000).toISOString() }, [B])} reset role; update challenges set starts_at = now() - interval '10 days', ends_at = now() - interval '9 days' where id=${ctx('cday')}::uuid; ${solo('before-accept', 6, B)} update sets set started_at = (select starts_at + interval '1 hour' from challenges where id=${ctx('cday')}::uuid), ended_at = (select starts_at + interval '1 hour 2 minutes' from challenges where id=${ctx('cday')}::uuid), received_at = (select starts_at + interval '2 hours' from challenges where id=${ctx('cday')}::uuid) where client_set_id='before-accept'; select coalesce((select valid_reps from challenge_standings where challenge_id=${ctx('cday')}::uuid and user_id='${B}'), 0) before; ${as(B)} update challenge_participants set status='accepted' where challenge_id=${ctx('cday')}::uuid and user_id='${B}'; reset role; select valid_reps after from challenge_standings where challenge_id=${ctx('cday')}::uuid and user_id='${B}'; ${solo('outside-day', 9, A, { start: Date.now() - 3 * 24 * 3600 * 1000 })} ${solo('inside-day', 4, A)} update sets set started_at = (select starts_at + interval '3 hours' from challenges where id=${ctx('cday')}::uuid), ended_at = (select starts_at + interval '3 hours 2 minutes' from challenges where id=${ctx('cday')}::uuid), received_at = (select starts_at + interval '4 hours' from challenges where id=${ctx('cday')}::uuid) where client_set_id='inside-day'; select valid_reps mine from challenge_standings where challenge_id=${ctx('cday')}::uuid and user_id='${A}';`],
  ['slice5: a forfeited later set stays out and the higher total wins', `${as(A)} ${create('cdraw', { kind: 'total', window: 'custom', customStartsAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(), customEndsAt: new Date(Date.now() + 2 * 3600 * 1000).toISOString() }, [B])} reset role; ${as(B)} update challenge_participants set status='accepted' where challenge_id=${ctx('cdraw')}::uuid and user_id='${B}'; reset role; ${solo('draw-a', 10, A)} ${solo('draw-b', 4, B)} ${as(B)} update challenge_participants set status='forfeited' where challenge_id=${ctx('cdraw')}::uuid and user_id='${B}'; reset role; ${solo('draw-b2', 20, B)} update sets set started_at = now() - interval '40 minutes', received_at = now() - interval '30 minutes' where client_set_id in ('draw-a','draw-b'); update challenges set ends_at = now() - interval '16 minutes' where id=${ctx('cdraw')}::uuid; select valid_reps, user_id::text = '${A}' me from challenge_standings where challenge_id=${ctx('cdraw')}::uuid order by user_id; select finalize_challenges(); select status, (select count(*) from challenge_results r where r.challenge_id=${ctx('cdraw')}::uuid and r.is_winner) winners from challenges where id=${ctx('cdraw')}::uuid;`],
);
Object.assign(checks, {
  'slice5: accepting later pulls earlier sets in; a set outside the window does not': (r) => {
    const before = r.find((x) => x[0] && 'before' in x[0])[0];
    const after = r.find((x) => x[0] && 'after' in x[0])[0];
    const mine = r.find((x) => x[0] && 'mine' in x[0])[0];
    ok(Number(before.before) === 0, 'counted before accept ' + JSON.stringify(before));
    ok(Number(after.after) === 6, 'accept did not pull the set ' + JSON.stringify(after));
    ok(Number(mine.mine) === 4, 'outside set counted ' + JSON.stringify(mine));
  },
  'slice5: a forfeited later set stays out and the higher total wins': (r) => {
    const rows = r.find((x) => x[0] && 'me' in x[0]);
    const a = rows.find((x) => x.me === true);
    const b = rows.find((x) => x.me === false);
    ok(Number(a.valid_reps) === 10 && Number(b.valid_reps) === 4, 'reps ' + JSON.stringify(rows));
    const done = r[r.length - 1][0];
    ok(done.status === 'completed' && Number(done.winners) === 1, 'lock ' + JSON.stringify(done));
  },
});

const placeSet = (id, k, offsetSql) =>
  `update sets s set started_at = c.starts_at + ${offsetSql}, ended_at = c.starts_at + ${offsetSql} + interval '2 minutes', received_at = c.starts_at + ${offsetSql} + interval '30 minutes' from challenges c where s.client_set_id='${id}' and c.id=${ctx(k)}::uuid;`;

steps.push(
  ['slice6: a streak without a goal is rejected (expect ERR)', `${as(A)} select create_challenge(${q({ kind: 'streak', streakDays: 7, friendIds: [B] })}); reset role;`],
  ['slice6: an invitee without a goal cannot accept (expect ERR)', `${as(A)} select enroll_goal(${q({ customDailyReps: 10 })}); reset role; ${as(A)} ${create('snogoal', { kind: 'streak', streakDays: 7 }, [B])} reset role; ${as(B)} update challenge_participants set status='accepted' where challenge_id=${ctx('snogoal')}::uuid and user_id='${B}'; reset role;`],
  ['slice6: the last person still hitting wins before the window ends', `
    ${as(A)} select enroll_goal(${q({ customDailyReps: 10 })}); reset role;
    ${as(B)} select enroll_goal(${q({ customDailyReps: 20 })}); reset role;
    ${as(A)} ${create('stk', { kind: 'streak', streakDays: 7 }, [B])} reset role;
    select streak_floor_reps as a_floor, joined_time_zone as a_zone from challenge_participants where challenge_id=${ctx('stk')}::uuid and user_id='${A}';
    ${as(B)} update challenge_participants set status='accepted' where challenge_id=${ctx('stk')}::uuid and user_id='${B}'; reset role;
    select streak_floor_reps as b_floor from challenge_participants where challenge_id=${ctx('stk')}::uuid and user_id='${B}';
    select set_config('request.jwt.claim.sub','',false);
    update challenges set
      starts_at = ((date_trunc('day', now() at time zone 'UTC') - interval '2 days') at time zone 'UTC'),
      ends_at = ((date_trunc('day', now() at time zone 'UTC') - interval '2 days') at time zone 'UTC') + interval '7 days'
      where id=${ctx('stk')}::uuid;
    update challenge_participants set
      responded_at = (select starts_at + interval '1 hour' from challenges where id=${ctx('stk')}::uuid),
      joined_time_zone = 'UTC'
      where challenge_id=${ctx('stk')}::uuid and status='accepted';
    ${solo('st-b-0', 24, B)}
    ${solo('st-b-1', 24, B)}
    ${placeSet('st-b-0', 'stk', "interval '2 hours'")}
    ${placeSet('st-b-1', 'stk', "interval '1 day 2 hours'")}
    select user_id::text = '${A}' as me, days_survived, (eliminated_on is not null) as out
      from challenge_standings where challenge_id=${ctx('stk')}::uuid order by user_id;
    select (ends_at > now()) as still_open from challenges where id=${ctx('stk')}::uuid;
    ${as(A)} select p->>'streakFloorReps' as mine_floor
      from jsonb_array_elements(my_challenges(${ctx('stk')}::uuid)->0->'participants') p
      where (p->>'isMe')::boolean; reset role;
    select finalize_challenges();
    select status, (ends_at > finished_at) as ended_early,
      (select is_winner from challenge_results where challenge_id=${ctx('stk')}::uuid and user_id='${A}') as a_win,
      (select is_winner from challenge_results where challenge_id=${ctx('stk')}::uuid and user_id='${B}') as b_win,
      (select days_survived from challenge_results where challenge_id=${ctx('stk')}::uuid and user_id='${B}') as b_days
      from challenges where id=${ctx('stk')}::uuid;
  `],
  ['slice6: changing the goal does not lower the frozen bar', `
    select streak_floor_reps as before from challenge_participants where challenge_id=${ctx('stk')}::uuid and user_id='${A}';
    ${as(A)} select enroll_goal(${q({ programId: 'first_20' })}); reset role;
    select streak_floor_reps as after from challenge_participants where challenge_id=${ctx('stk')}::uuid and user_id='${A}';
    ${as(A)} ${create('sprog', { kind: 'streak', streakDays: 7 }, [B])} reset role;
    select streak_floor_reps as program_floor from challenge_participants where challenge_id=${ctx('sprog')}::uuid and user_id='${A}';
  `],
  ['slice6: a team locks when the total hits, and a miss has no winner', `
    ${as(A)} ${create('thit', { kind: 'team', window: 'week', targetReps: 10 }, [B])} reset role;
    ${as(B)} update challenge_participants set status='accepted' where challenge_id=${ctx('thit')}::uuid and user_id='${B}'; reset role;
    select (ends_at > now()) as open, coalesce((select max(team_total) from challenge_standings where challenge_id=${ctx('thit')}::uuid), 0) as total
      from challenges where id=${ctx('thit')}::uuid;
    select finalize_challenges();
    select c.status, (c.ends_at > c.finished_at) as early,
      (select count(*) from challenge_results r where r.challenge_id=c.id and r.is_winner) as winners
      from challenges c where c.id=${ctx('thit')}::uuid;
    ${as(A)} ${create('tzero', { kind: 'team', targetReps: 10, window: 'custom', customStartsAt: new Date(Date.now() - 3600 * 1000).toISOString(), customEndsAt: new Date(Date.now() + 2 * 3600 * 1000).toISOString() }, [B])} reset role;
    ${as(B)} update challenge_participants set status='accepted' where challenge_id=${ctx('tzero')}::uuid and user_id='${B}'; reset role;
    ${solo('team-zero-a', 12, A)}
    update challenges set starts_at = now() - interval '20 days', ends_at = now() - interval '20 days' + interval '2 hours' where id=${ctx('tzero')}::uuid;
    ${placeSet('team-zero-a', 'tzero', "interval '20 minutes'")}
    select finalize_challenges();
    select user_id::text = '${B}' as b, valid_reps, is_winner, team_total from challenge_results where challenge_id=${ctx('tzero')}::uuid order by user_id;
    ${as(A)} ${create('tmiss', { kind: 'team', targetReps: 500, window: 'custom', customStartsAt: new Date(Date.now() - 3600 * 1000).toISOString(), customEndsAt: new Date(Date.now() + 2 * 3600 * 1000).toISOString() }, [B])} reset role;
    ${as(B)} update challenge_participants set status='accepted' where challenge_id=${ctx('tmiss')}::uuid and user_id='${B}'; reset role;
    update challenges set starts_at = now() - interval '25 days', ends_at = now() - interval '25 days' + interval '2 hours' where id=${ctx('tmiss')}::uuid;
    select finalize_challenges();
    select status, (select coalesce(max(team_total), 0) from challenge_results where challenge_id=${ctx('tmiss')}::uuid) as total,
      (select count(*) from challenge_results where challenge_id=${ctx('tmiss')}::uuid and is_winner) as winners
      from challenges where id=${ctx('tmiss')}::uuid;
  `],
  ['slice6: a forfeited teammate cannot win and later reps stay out', `
    ${as(A)} ${create('tfor', { kind: 'team', targetReps: 15, window: 'custom', customStartsAt: new Date(Date.now() - 3600 * 1000).toISOString(), customEndsAt: new Date(Date.now() + 2 * 3600 * 1000).toISOString() }, [B])} reset role;
    ${as(B)} update challenge_participants set status='accepted' where challenge_id=${ctx('tfor')}::uuid and user_id='${B}'; reset role;
    ${solo('team-for-a', 12, A)}
    ${solo('team-for-b', 6, B)}
    ${as(B)} update challenge_participants set status='forfeited' where challenge_id=${ctx('tfor')}::uuid and user_id='${B}'; reset role;
    ${solo('team-for-b2', 30, B)}
    update challenges set starts_at = now() - interval '22 days', ends_at = now() - interval '22 days' + interval '2 hours' where id=${ctx('tfor')}::uuid;
    ${placeSet('team-for-a', 'tfor', "interval '15 minutes'")}
    ${placeSet('team-for-b', 'tfor', "interval '40 minutes'")}
    select finalize_challenges();
    select user_id::text = '${A}' as a, valid_reps, is_winner, team_total from challenge_results where challenge_id=${ctx('tfor')}::uuid order by user_id;
    ${as(B)} select count(*)::int as seen from sets where client_set_id='team-for-a'; reset role;
  `],
  ['slice6: a short streak is rejected (expect ERR)', `${as(A)} select create_challenge(${q({ kind: 'streak', streakDays: 2, friendIds: [B] })}); reset role;`],
  ['slice6: a tiny team target is rejected (expect ERR)', `${as(A)} select create_challenge(${q({ kind: 'team', window: 'week', targetReps: 5, friendIds: [B] })}); reset role;`],
  ['slice6: the frozen bar cannot be edited (expect ERR)', `${as(B)} update challenge_participants set streak_floor_reps=1 where challenge_id=${ctx('stk')}::uuid and user_id='${B}'; reset role;`],
);

Object.assign(checks, {
  'slice6: the last person still hitting wins before the window ends': (r) => {
    const a = r.find((set) => set[0] && 'a_floor' in set[0])[0];
    const b = r.find((set) => set[0] && 'b_floor' in set[0])[0];
    ok(Number(a.a_floor) === 10 && a.a_zone === 'UTC', 'A floor ' + JSON.stringify(a));
    ok(Number(b.b_floor) === 20, 'B floor ' + JSON.stringify(b));
    const stand = r.find((set) => set[0] && 'out' in set[0]);
    const aRow = stand.find((row) => row.me === true);
    const bRow = stand.find((row) => row.me === false);
    ok(aRow.out === true && Number(aRow.days_survived) === 0, 'A survived ' + JSON.stringify(aRow));
    ok(bRow.out === false && Number(bRow.days_survived) >= 1, 'B survived ' + JSON.stringify(bRow));
    const open = r.find((set) => set[0] && 'still_open' in set[0])[0];
    ok(open.still_open === true, 'window already closed');
    const mine = r.find((set) => set[0] && 'mine_floor' in set[0])[0];
    ok(Number(mine.mine_floor) === 10, 'document ' + JSON.stringify(mine));
    const done = r.find((set) => set[0] && 'a_win' in set[0])[0];
    ok(done.status === 'completed' && done.ended_early === true && done.a_win === false && done.b_win === true && Number(done.b_days) >= 1, 'lock ' + JSON.stringify(done));
  },
  'slice6: changing the goal does not lower the frozen bar': (r) => {
    const before = r.find((set) => set[0] && 'before' in set[0])[0];
    const after = r.find((set) => set[0] && 'after' in set[0])[0];
    const program = r.find((set) => set[0] && 'program_floor' in set[0])[0];
    ok(Number(before.before) === 10 && Number(after.after) === 10, 'frozen ' + JSON.stringify({ before, after }));
    ok(Number(program.program_floor) === 10, 'sunday floor ' + JSON.stringify(program));
  },
  'slice6: a team locks when the total hits, and a miss has no winner': (r) => {
    const open = r.find((set) => set[0] && 'open' in set[0])[0];
    ok(open.open === true && Number(open.total) >= 1, 'not already over ' + JSON.stringify(open));
    const hit = r.find((set) => set[0] && 'early' in set[0])[0];
    ok(hit.status === 'completed' && hit.early === true && Number(hit.winners) === 2, 'early ' + JSON.stringify(hit));
    const zero = r.find((set) => set[0] && 'b' in set[0]);
    const b = zero.find((row) => row.b === true);
    const a = zero.find((row) => row.b === false);
    ok(b.is_winner === true && Number(b.valid_reps) === 0, 'zero still wins ' + JSON.stringify(b));
    ok(a.is_winner === true && Number(a.valid_reps) === 12 && Number(a.team_total) === 12, 'contribution ' + JSON.stringify(a));
    const miss = r[r.length - 1][0];
    ok(miss.status === 'completed' && Number(miss.total) === 0 && Number(miss.winners) === 0, 'miss ' + JSON.stringify(miss));
  },
  'slice6: a forfeited teammate cannot win and later reps stay out': (r) => {
    const rows = r.find((set) => set[0] && 'a' in set[0]);
    const a = rows.find((row) => row.a === true);
    const b = rows.find((row) => row.a === false);
    ok(Number(a.valid_reps) === 12 && a.is_winner === true && Number(a.team_total) === 18, 'A ' + JSON.stringify(a));
    ok(Number(b.valid_reps) === 6 && b.is_winner === false, 'B ' + JSON.stringify(b));
    const seen = r.find((set) => set[0] && 'seen' in set[0])[0];
    ok(Number(seen.seen) === 0, 'raw set leaked ' + JSON.stringify(seen));
  },
});

const NA = 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7';
const NB = 'b8b8b8b8-b8b8-4b8b-8b8b-b8b8b8b8b8b8';
const NC = 'c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9';
const ND = 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0';
const NE = 'e4e4e4e4-e4e4-4e4e-8e4e-e4e4e4e4e4e4';
const NG = 'f5f5f5f5-f5f5-4f5f-8f5f-f5f5f5f5f5f5';

// Isolated windows so earlier week sets are not counted as an opening score.
const setWinA = Date.now() + 3 * 86400000;
const setWinB = Date.now() + 7 * 86400000;
const customWin = (startMs) => ({
  kind: 'total',
  window: 'custom',
  customStartsAt: new Date(startMs - 86400000).toISOString(),
  customEndsAt: new Date(startMs + 2 * 86400000).toISOString(),
});
const remWin = {
  kind: 'total',
  window: 'custom',
  customStartsAt: new Date(Date.now() - 20 * 3600 * 1000).toISOString(),
  customEndsAt: new Date(Date.now() + 1 * 3600 * 1000).toISOString(),
};
const halfWin = {
  kind: 'total',
  window: 'custom',
  customStartsAt: new Date(Date.now() - 6 * 3600 * 1000).toISOString(),
  customEndsAt: new Date(Date.now() + 4 * 3600 * 1000).toISOString(),
};

steps.push(
  ['slice7: nudge helpers stay private and anon cannot read prefs (expect ERR)', `
    select count(*)::int as exposed from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('queue_personal_nudges', 'league_board', 'nudge_pref');
    set role anon; select * from notification_prefs; reset role;
  `],
  ['slice7: setup accounts, tokens, and prefs', `
    insert into auth.users values ('${NA}'),('${NB}'),('${NC}'),('${ND}');
    ${as(NA)} insert into profiles(id, username, display_name, time_zone) values ('${NA}', 'nina', 'Nina', 'UTC'); reset role;
    ${as(NB)} insert into profiles(id, username, display_name, time_zone) values ('${NB}', 'nate', 'Nate', 'UTC'); reset role;
    ${as(NC)} insert into profiles(id, username, display_name, time_zone) values ('${NC}', 'cleo', 'Cleo', 'UTC'); reset role;
    ${as(ND)} insert into profiles(id, username, display_name, time_zone) values ('${ND}', 'drew', 'Drew', 'UTC'); reset role;
    insert into goal_enrollments (user_id, custom_daily_reps, started_on, recorded_time_zone) values
      ('${NB}', 10, (now() at time zone 'UTC')::date - 3, 'UTC'),
      ('${NC}', 4, (now() at time zone 'UTC')::date - 3, 'UTC'),
      ('${ND}', 30, (now() at time zone 'UTC')::date - 1, 'UTC');
    ${as(NA)} select register_push_token(register_device('nudge-na','iPhone17,1','26.1'), 'ExponentPushToken[nudgena]'); reset role;
    ${as(NB)} select register_push_token(register_device('nudge-nb','iPhone17,1','26.1'), 'ExponentPushToken[nudgenb]'); reset role;
    ${as(ND)} select register_push_token(register_device('nudge-nd','iPhone17,1','26.1'), 'ExponentPushToken[nudgend]'); reset role;
    insert into notification_prefs (user_id, daily_nudge, pass_ping, weekly_recap, quiet_start, quiet_end, nudge_local_time, recap_weekday, recap_local_time)
    values
      ('${NA}', true, true, false, '21:00', '08:00', '18:00', 7, '18:00'),
      ('${NB}', true, true, false, '21:00', '08:00', '18:00', 7, '18:00'),
      ('${ND}', true, false, true,
        ((now() at time zone 'UTC') - interval '2 hours')::time,
        ((now() at time zone 'UTC') + interval '2 hours')::time,
        '00:00', extract(isodow from (now() at time zone 'UTC'))::smallint, '00:00')
    on conflict (user_id) do update set
      daily_nudge = excluded.daily_nudge,
      pass_ping = excluded.pass_ping,
      weekly_recap = excluded.weekly_recap,
      quiet_start = excluded.quiet_start,
      quiet_end = excluded.quiet_end,
      nudge_local_time = excluded.nudge_local_time,
      recap_weekday = excluded.recap_weekday,
      recap_local_time = excluded.recap_local_time;
    ${as(NA)} select send_friend_request('nate'); reset role;
    ${as(NB)} select respond_friend_request('${NA}', true); reset role;
    ${as(NA)} select send_friend_request('cleo'); reset role;
    ${as(NC)} select respond_friend_request('${NA}', true); reset role;
  `],
  ['slice7: a person cannot read or write someone else prefs', `
    ${as(NA)} select count(*)::int as mine from notification_prefs where user_id = '${NA}';
    select count(*)::int as drew from notification_prefs where user_id = '${ND}'; reset role;
    ${as(NA)} update notification_prefs set daily_nudge = false where user_id = '${ND}'; reset role;
    select daily_nudge as drew_still from notification_prefs where user_id = '${ND}';
  `],
  ['slice7: daily nudge waits out quiet hours, then sends once', `
    select public.finalize_challenges();
    select count(*)::int as queued, bool_and(not_before is not null) as held
      from private.notification_outbox where kind = 'daily_nudge' and user_id = '${ND}';
    select set_config('request.jwt.claim.sub','',false); set role service_role;
    select count(*)::int as claimed from public.lease_notifications(50) where user_id = '${ND}' and kind = 'daily_nudge';
    reset role;
    select sent_at is null as still_waiting from private.notification_outbox where kind = 'daily_nudge' and user_id = '${ND}';
    update notification_prefs set quiet_start = '00:00', quiet_end = '00:00' where user_id = '${ND}';
    select set_config('request.jwt.claim.sub','',false); set role service_role;
    select kind, (facts->'nudge'->>'target')::int as target, (facts->'nudge'->>'reps')::int as reps
      from public.lease_notifications(50) where user_id = '${ND}' and kind = 'daily_nudge';
    reset role;
    select public.settle_notifications(
      array(select o.id from private.notification_outbox o where o.kind = 'daily_nudge' and o.user_id = '${ND}'),
      '{}'::bigint[]);
    select sent_at is not null as marked_sent from private.notification_outbox where kind = 'daily_nudge' and user_id = '${ND}';
    select public.finalize_challenges();
    select count(*)::int as still_one from private.notification_outbox where kind = 'daily_nudge' and user_id = '${ND}';
  `],
  ['slice7: no token and no goal means no server daily reminder', `
    select count(*)::int as cleo from private.notification_outbox where kind = 'daily_nudge' and user_id = '${NC}';
    select count(*)::int as nina from private.notification_outbox where kind = 'daily_nudge' and user_id = '${NA}';
  `],
  ['slice7: a total pass pings, and an improvement-only lead does not', `
    ${solo('nudge-na', 5, NA)}
    ${solo('nudge-nb', 12, NB)}
    ${solo('nudge-nc', 4, NC)}
    select public.finalize_challenges();
    select public.finalize_challenges();
    select actor_id::text = '${NB}' as nate, dedupe_key like 'total:%' as total_key
      from private.notification_outbox where kind = 'pass_ping' and user_id = '${NA}' and actor_id = '${NB}';
    select count(*)::int as cleo from private.notification_outbox where kind = 'pass_ping' and user_id = '${NA}' and actor_id = '${NC}';
    select count(*)::int as n from private.notification_outbox where kind = 'pass_ping' and user_id = '${NA}';
    select count(*)::int as imp from private.notification_outbox where dedupe_key like 'improvement:%';
  `],
  ['slice7: the pass board matches my_league', `
    ${as(NA)} select my_league() as my_league; reset role;
    select user_id::text = '${NA}' as me, reps from private.league_board('${NA}', now()) where user_id = '${NA}';
  `],
  ['slice7: Sunday recap is once per week and names the week', `
    select dedupe_key = (
      ((now() at time zone 'UTC')::date - (extract(isodow from (now() at time zone 'UTC')::date)::int - 1))
    )::text as week_key
    from private.notification_outbox where kind = 'weekly_recap' and user_id = '${ND}';
    select count(*)::int as n from private.notification_outbox where kind = 'weekly_recap' and user_id = '${ND}';
  `],
  ['slice7: recap facts are reps and goal days only', `
    select private.recap_facts(
      '${ND}',
      ((now() at time zone 'UTC')::date - (extract(isodow from (now() at time zone 'UTC')::date)::int - 1))::text
    ) as recap;
  `],
  ['slice7: a window challenge stays quiet for an outsider or a small opening set', `
    ${as(NA)} ${create('nwin', customWin(setWinA), [NB])} reset role;
    ${as(NB)} update challenge_participants set status = 'accepted' where challenge_id = ${ctx('nwin')}::uuid and user_id = '${NB}'; reset role;
    ${solo('nudge-out-1', 30, NC, { start: setWinA })}
    ${solo('nudge-win-1', 6, NA, { start: setWinA })}
    ${solo('nudge-win-2', 6, NA, { start: setWinA + 60000 })}
    select
      (select count(*)::int from private.notification_outbox
        where kind = 'set_submitted' and challenge_id = ${ctx('nwin')}::uuid) as n;
  `],
  ['slice7: taking the lead notifies, a later milestone is throttled', `
    ${solo('nudge-win-nb-16', 16, NB, { start: setWinA + 120000 })}
    ${solo('nudge-win-nb-20', 20, NB, { start: setWinA + 180000 })}
    select
      (select count(*)::int from private.notification_outbox
        where kind = 'set_submitted' and user_id = '${NA}' and challenge_id = ${ctx('nwin')}::uuid
          and actor_id = '${NB}') as n,
      (select dedupe_key from private.notification_outbox
        where kind = 'set_submitted' and user_id = '${NA}' and challenge_id = ${ctx('nwin')}::uuid
          and actor_id = '${NB}' limit 1) as lead_key;
  `],
  ['slice7: an uncontested opening at a milestone notifies', `
    ${as(NA)} ${create('nwinm', customWin(setWinB), [NB])} reset role;
    ${as(NB)} update challenge_participants set status = 'accepted' where challenge_id = ${ctx('nwinm')}::uuid and user_id = '${NB}'; reset role;
    ${solo('nudge-mile-30', 30, NA, { start: setWinB })}
    select count(*)::int as n
      from private.notification_outbox
     where kind = 'set_submitted' and user_id = '${NB}' and challenge_id = ${ctx('nwinm')}::uuid and actor_id = '${NA}';
  `],
  ['slice7: ranks are only the caller aggregate', `
    ${as(NA)} select my_recap_ranks(null) as ranks; reset role;
    ${as(NC)} select my_recap_ranks(null) as ranks; reset role;
  `],
  ['slice7: anon cannot lease or settle (expect ERR)', `
    set role anon; select * from public.lease_notifications(1); reset role;
  `],
  ['slice7: the old claim leaves a new kind unsent, and settle records the attempt', `
    update notification_prefs set quiet_start = '00:00', quiet_end = '00:00' where user_id = '${NA}';
    insert into private.notification_outbox (kind, user_id, dedupe_key) values
      ('friend_request', '${NA}', 'hold-old'),
      ('daily_nudge', '${NA}', '1970-01-01');
    select set_config('request.jwt.claim.sub','',false); set role service_role;
    select count(*)::int as claimed_nudge from public.claim_notifications(1000) where kind = 'daily_nudge';
    reset role;
    select sent_at is null as nudge_unsent, failed_at is null as nudge_open
      from private.notification_outbox where kind = 'daily_nudge' and user_id = '${NA}' and dedupe_key = '1970-01-01';
    select sent_at is not null as old_kind_sent
      from private.notification_outbox where kind = 'friend_request' and user_id = '${NA}' and dedupe_key = 'hold-old';
    select set_config('request.jwt.claim.sub','',false); set role service_role;
    select count(*)::int as leased from public.lease_notifications(50)
     where user_id = '${NA}' and kind = 'daily_nudge';
    select count(*)::int as second from public.lease_notifications(50)
     where user_id = '${NA}' and kind = 'daily_nudge';
    reset role;
    select sent_at is null as leased_not_sent, leased_until is not null as held
      from private.notification_outbox where kind = 'daily_nudge' and user_id = '${NA}' and dedupe_key = '1970-01-01';
    select public.release_notifications(array(
      select o.id from private.notification_outbox o
       where o.kind = 'daily_nudge' and o.user_id = '${NA}' and o.dedupe_key = '1970-01-01'));
    select set_config('request.jwt.claim.sub','',false); set role service_role;
    select count(*)::int as again from public.lease_notifications(50)
     where user_id = '${NA}' and kind = 'daily_nudge';
    reset role;
    select public.settle_notifications('{}'::bigint[], array(
      select o.id from private.notification_outbox o
       where o.kind = 'daily_nudge' and o.user_id = '${NA}' and o.dedupe_key = '1970-01-01'));
    select sent_at is null as not_sent, failed_at is not null as failed
      from private.notification_outbox where kind = 'daily_nudge' and user_id = '${NA}' and dedupe_key = '1970-01-01';
  `],
  ['slice7: a lead from before prefs exist does not ping, a later pass does', `
    insert into auth.users values ('${NE}'),('${NG}');
    ${as(NE)} insert into profiles(id, username, display_name, time_zone) values ('${NE}', 'elle', 'Elle', 'UTC'); reset role;
    ${as(NG)} insert into profiles(id, username, display_name, time_zone) values ('${NG}', 'gabe', 'Gabe', 'UTC'); reset role;
    ${as(NE)} select register_push_token(register_device('nudge-ne','iPhone17,1','26.1'), 'ExponentPushToken[nudgene]'); reset role;
    ${as(NE)} select send_friend_request('nate'); reset role;
    ${as(NB)} select respond_friend_request('${NE}', true); reset role;
    ${as(NE)} select send_friend_request('gabe'); reset role;
    ${as(NG)} select respond_friend_request('${NE}', true); reset role;
    select public.finalize_challenges();
    select count(*)::int as historical from private.notification_outbox where kind = 'pass_ping' and user_id = '${NE}';
    ${solo('nudge-ng', 8, NG)}
    select public.finalize_challenges();
    select count(*)::int as later, bool_or(actor_id::text = '${NG}') as gabe, bool_and(dedupe_key like 'total:%') as total_key
      from private.notification_outbox where kind = 'pass_ping' and user_id = '${NE}';
  `],
);

Object.assign(checks, {
  'slice7: a person cannot read or write someone else prefs': (r) => {
    ok(r[0][0].mine === 1, 'own row ' + JSON.stringify(r[0]));
    ok(r[1][0].drew === 0, 'other row visible ' + JSON.stringify(r[1]));
    ok(r[2][0].drew_still === true, 'other row changed ' + JSON.stringify(r[2]));
  },
  'slice7: daily nudge waits out quiet hours, then sends once': (r) => {
    const queued = r.find((set) => set[0] && 'queued' in set[0])[0];
    ok(queued.queued === 1 && queued.held === true, 'queue ' + JSON.stringify(queued));
    const claimed = r.find((set) => set[0] && 'claimed' in set[0])[0];
    ok(claimed.claimed === 0, 'sent during quiet hours ' + JSON.stringify(claimed));
    const waiting = r.find((set) => set[0] && 'still_waiting' in set[0])[0];
    ok(waiting.still_waiting === true, 'quiet hours deleted it ' + JSON.stringify(waiting));
    const sent = r.find((set) => set[0] && 'target' in set[0])[0];
    ok(sent.kind === 'daily_nudge' && sent.target === 30 && sent.reps === 0, 'text facts ' + JSON.stringify(sent));
    const once = r.find((set) => set[0] && 'still_one' in set[0])[0];
    ok(once.still_one === 1, 'dedupe ' + JSON.stringify(once));
    const marked = r.find((set) => set[0] && 'marked_sent' in set[0])[0];
    ok(marked.marked_sent === true, 'sent before settle ' + JSON.stringify(marked));
  },
  'slice7: no token and no goal means no server daily reminder': (r) => {
    ok(r[0][0].cleo === 0 && r[1][0].nina === 0, JSON.stringify(r));
  },
  'slice7: a total pass pings, and an improvement-only lead does not': (r) => {
    const nate = r.find((set) => set[0] && 'nate' in set[0])[0];
    const cleo = r.find((set) => set[0] && 'cleo' in set[0])[0];
    const n = r.find((set) => set[0] && 'n' in set[0] && !('nate' in set[0]) && !('cleo' in set[0]))[0];
    const imp = r.find((set) => set[0] && 'imp' in set[0])[0];
    ok(nate.nate === true && nate.total_key === true, 'total ' + JSON.stringify(nate));
    ok(cleo.cleo === 0, 'no improvement-only ping ' + JSON.stringify(cleo));
    ok(n.n === 1, 'count ' + JSON.stringify(n));
    ok(imp.imp === 0, 'no improvement keys ' + JSON.stringify(imp));
  },
  'slice7: the pass board matches my_league': (r) => {
    const doc = leagueDoc(r);
    const nina = doc.total.find((row) => row.userId === NA);
    const board = r.map((set) => set[0]).reverse().find((row) => row && row.me != null);
    ok(Number(nina.reps) === Number(board.reps), 'reps ' + JSON.stringify({ nina, board }));
    ok(Array.isArray(doc.improvement) && doc.improvement.length === 0, 'empty improvement ' + JSON.stringify(doc.improvement));
  },
  'slice7: Sunday recap is once per week and names the week': (r) => {
    ok(r[0][0].week_key === true, 'key ' + JSON.stringify(r[0]));
    ok(r[1][0].n === 1, 'count ' + JSON.stringify(r[1]));
  },
  'slice7: recap facts are reps and goal days only': (r) => {
    const raw = r.map((set) => set[0]).reverse().find((row) => row && row.recap != null).recap;
    const recap = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const keys = Object.keys(recap).sort();
    ok(keys.join(',') === 'goalDaysHit,goalDaysScheduled,reps', 'keys ' + JSON.stringify(recap));
    ok(Number.isInteger(Number(recap.reps)) && Number(recap.reps) >= 0, 'reps ' + JSON.stringify(recap));
    ok(Number.isInteger(Number(recap.goalDaysHit)) && Number.isInteger(Number(recap.goalDaysScheduled)), 'goals ' + JSON.stringify(recap));
    ok(!('improvementRank' in recap) && !('totalRank' in recap) && !('totalCrown' in recap) && !('friends' in recap), 'ranks leftover ' + JSON.stringify(recap));
  },
  'slice7: a window challenge stays quiet for an outsider or a small opening set': (r) => {
    const row = r[r.length - 1][0];
    ok(row.n === 0, 'window opening ' + JSON.stringify(row));
  },
  'slice7: taking the lead notifies, a later milestone is throttled': (r) => {
    const row = r[r.length - 1][0];
    ok(row.n === 1 && String(row.lead_key || '').startsWith('set:'), 'lead/throttle ' + JSON.stringify(row));
  },
  'slice7: an uncontested opening at a milestone notifies': (r) => {
    const row = r[r.length - 1][0];
    ok(row.n === 1, 'milestone opening ' + JSON.stringify(row));
  },
  'slice7: ranks are only the caller aggregate': (r) => {
    const nina = typeof r[0][0].ranks === 'string' ? JSON.parse(r[0][0].ranks) : r[0][0].ranks;
    const cleo = typeof r[1][0].ranks === 'string' ? JSON.parse(r[1][0].ranks) : r[1][0].ranks;
    ok(nina.friends === true && nina.totalRank >= 1 && !('reps' in nina) && !('improvementRank' in nina), 'nina ' + JSON.stringify(nina));
    ok(cleo.friends === true && !('userId' in cleo) && !('improvementRank' in cleo), 'cleo ' + JSON.stringify(cleo));
  },
  'slice7: the old claim leaves a new kind unsent, and settle records the attempt': (r) => {
    const claimed = r.find((set) => set[0] && 'claimed_nudge' in set[0])[0];
    const nudge = r.find((set) => set[0] && 'nudge_unsent' in set[0])[0];
    const oldKind = r.find((set) => set[0] && 'old_kind_sent' in set[0])[0];
    const leased = r.find((set) => set[0] && 'leased' in set[0])[0];
    const second = r.find((set) => set[0] && 'second' in set[0])[0];
    const held = r.find((set) => set[0] && 'held' in set[0])[0];
    const again = r.find((set) => set[0] && 'again' in set[0])[0];
    const failed = r.find((set) => set[0] && 'failed' in set[0])[0];
    ok(claimed.claimed_nudge === 0, 'old claim took the nudge ' + JSON.stringify(claimed));
    ok(nudge.nudge_unsent === true && nudge.nudge_open === true, 'nudge dropped ' + JSON.stringify(nudge));
    ok(oldKind.old_kind_sent === true, 'old kind not claimed ' + JSON.stringify(oldKind));
    ok(leased.leased === 1 && second.second === 0, 'lease ' + JSON.stringify({ leased, second }));
    ok(held.leased_not_sent === true && held.held === true, 'lease marked sent ' + JSON.stringify(held));
    ok(again.again === 1, 'release ' + JSON.stringify(again));
    ok(failed.not_sent === true && failed.failed === true, 'fail ' + JSON.stringify(failed));
  },
  'slice7: a lead from before prefs exist does not ping, a later pass does': (r) => {
    const historical = r.find((set) => set[0] && 'historical' in set[0])[0];
    const later = r.find((set) => set[0] && 'later' in set[0])[0];
    ok(historical.historical === 0, 'backlog ' + JSON.stringify(historical));
    ok(later.later === 1 && later.gabe === true && later.total_key === true, 'later ' + JSON.stringify(later));
  },
});

const windowStart = new Date(Date.now() - 3600 * 1000).toISOString();
const windowEnd = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
steps.push(
  ['standings: narrow rep count matches set_metrics for every set', `select count(*)::int as rep_mismatches from sets s join set_metrics m on m.set_id = s.id where m.good_or_better_reps is distinct from private.counted_reps(s.id);`],
  ['standings: each kind agrees between the view and the single-challenge function', `
    select set_config('request.jwt.claim.sub','',false);
    select c.kind::text as kind,
           count(*)::int as challenges,
           coalesce(sum(abs(q.view_n - q.fn_n)), 0)::int as count_gap,
           coalesce(sum(q.value_gap), 0)::int as value_gap
    from challenges c
    cross join lateral (
      select (select count(*) from challenge_standings s where s.challenge_id = c.id) as view_n,
             (select count(*) from private.challenge_rows(c.id)) as fn_n,
             (select count(*)
                from private.challenge_rows(c.id) r
                join challenge_standings s on s.challenge_id = c.id and s.user_id = r.user_id
               where s.valid_reps is distinct from r.valid_reps
                  or s.attempts_used is distinct from r.attempts_used
                  or s.rank is distinct from r.rank
                  or s.metric_value is distinct from r.metric_value
                  or s.days_survived is distinct from r.days_survived
                  or s.eliminated_on is distinct from r.eliminated_on
                  or s.team_total is distinct from r.team_total
                  or s.team_target is distinct from r.team_target
                  or s.is_winner is distinct from r.is_winner
                  or s.locked is distinct from r.locked
                  or s.best_set_id is distinct from r.best_set_id
                  or s.avg_depth_pct is distinct from r.avg_depth_pct
                  or s.tempo_score is distinct from r.tempo_score
                  or s.participant_status is distinct from r.participant_status) as value_gap
    ) q
    group by c.kind
    order by c.kind;
  `],
  ['standings: a total counts only in-window good-or-better reps, and my_challenges matches', `
    ${as(A)} ${create('eqtot', { kind: 'total', window: 'custom', customStartsAt: windowStart, customEndsAt: windowEnd }, [B])} reset role;
    ${solo('eq-a', 10, A, { bottoms: [0.14, 0.30] })}
    ${solo('eq-out', 8, A)}
    update sets set started_at = now() - interval '3 days', ended_at = now() - interval '3 days' + interval '2 minutes', received_at = now() - interval '3 days' + interval '3 minutes' where client_set_id = 'eq-out';
    select
      (select valid_reps from challenge_standings where challenge_id = ${ctx('eqtot')}::uuid and user_id = '${A}') as standing,
      (select coalesce(sum(m.good_or_better_reps), 0)::int
         from sets s
         join set_metrics m on m.set_id = s.id
         join challenges b on b.id = ${ctx('eqtot')}::uuid
        where s.user_id = '${A}'
          and s.started_at >= b.starts_at and s.started_at < b.ends_at
          and s.received_at <= b.ends_at + make_interval(secs => private.upload_grace_s())) as metrics,
      (select count(*)::int from sets s join challenges b on b.id = ${ctx('eqtot')}::uuid
        where s.client_set_id = 'eq-out' and s.started_at >= b.starts_at and s.started_at < b.ends_at) as outside_in_window,
      (select private.counted_reps(id) from sets where client_set_id = 'eq-a') as inside,
      (select private.counted_reps(id) from sets where client_set_id = 'eq-out') as outside;
    ${as(A)} select (p->>'validReps')::int as api_reps
      from jsonb_array_elements(my_challenges(${ctx('eqtot')}::uuid)->0->'participants') p
      where p->>'userId' = '${A}';
    reset role;
  `],
  ['standings: a team total is the sum of each player window, same as set_metrics', `
    ${as(A)} ${create('eqteam', { kind: 'team', targetReps: 40, window: 'custom', customStartsAt: windowStart, customEndsAt: windowEnd }, [B])} reset role;
    ${as(B)} update challenge_participants set status = 'accepted' where challenge_id = ${ctx('eqteam')}::uuid and user_id = '${B}'; reset role;
    ${solo('eq-team-a', 6, A)}
    ${solo('eq-team-b', 4, B, { bottoms: [0.14, 0.30] })}
    select
      (select valid_reps from challenge_standings where challenge_id = ${ctx('eqteam')}::uuid and user_id = '${A}') as a_reps,
      (select valid_reps from challenge_standings where challenge_id = ${ctx('eqteam')}::uuid and user_id = '${B}') as b_reps,
      (select max(team_total) from challenge_standings where challenge_id = ${ctx('eqteam')}::uuid) as team_total,
      (select coalesce(sum(m.good_or_better_reps), 0)::int
         from sets s join set_metrics m on m.set_id = s.id
         join challenges b on b.id = ${ctx('eqteam')}::uuid
         join challenge_participants p on p.challenge_id = b.id and p.user_id = s.user_id and p.status in ('accepted', 'forfeited')
        where s.user_id = '${A}'
          and s.started_at >= b.starts_at and s.started_at < b.ends_at
          and s.received_at <= b.ends_at + make_interval(secs => private.upload_grace_s())
          and (p.left_at is null or s.started_at < p.left_at)) as a_metrics,
      (select coalesce(sum(m.good_or_better_reps), 0)::int
         from sets s join set_metrics m on m.set_id = s.id
         join challenges b on b.id = ${ctx('eqteam')}::uuid
         join challenge_participants p on p.challenge_id = b.id and p.user_id = s.user_id and p.status in ('accepted', 'forfeited')
        where s.user_id = '${B}'
          and s.started_at >= b.starts_at and s.started_at < b.ends_at
          and s.received_at <= b.ends_at + make_interval(secs => private.upload_grace_s())
          and (p.left_at is null or s.started_at < p.left_at)) as b_metrics;
    ${as(A)} select (p->>'validReps')::int as b_api
      from jsonb_array_elements(my_challenges(${ctx('eqteam')}::uuid)->0->'participants') p
      where p->>'userId' = '${B}';
    reset role;
  `],
);

Object.assign(checks, {
  'standings: narrow rep count matches set_metrics for every set': (r) => ok(Number(r[0][0].rep_mismatches) === 0, 'counted reps ' + JSON.stringify(r[0])),
  'standings: each kind agrees between the view and the single-challenge function': (r) => {
    const rows = r.find((set) => set[0] && 'kind' in set[0]);
    for (const kind of ['best_set', 'total', 'streak', 'team']) {
      const row = rows.find((x) => x.kind === kind);
      ok(row && Number(row.challenges) > 0 && Number(row.count_gap) === 0 && Number(row.value_gap) === 0, kind + ' ' + JSON.stringify(rows));
    }
  },
  'standings: a total counts only in-window good-or-better reps, and my_challenges matches': (r) => {
    const row = r.find((set) => set[0] && 'standing' in set[0])[0];
    const api = r.find((set) => set[0] && 'api_reps' in set[0])[0];
    ok(Number(row.inside) > 0 && Number(row.outside) > 0 && Number(row.outside_in_window) === 0, 'sets ' + JSON.stringify(row));
    ok(Number(row.standing) === Number(row.metrics) && Number(row.standing) >= Number(row.inside), 'window ' + JSON.stringify(row));
    ok(Number(api.api_reps) === Number(row.standing), 'api ' + JSON.stringify(api));
  },
  'standings: a team total is the sum of each player window, same as set_metrics': (r) => {
    const row = r.find((set) => set[0] && 'team_total' in set[0])[0];
    const api = r.find((set) => set[0] && 'b_api' in set[0])[0];
    ok(Number(row.a_reps) === Number(row.a_metrics) && Number(row.b_reps) === Number(row.b_metrics), 'players ' + JSON.stringify(row));
    ok(Number(row.team_total) === Number(row.a_reps) + Number(row.b_reps), 'team ' + JSON.stringify(row));
    ok(Number(api.b_api) === Number(row.b_reps), 'api ' + JSON.stringify(api));
  },
});

// Hidden end reason (app 1.2.1+). Older builds omit it and get 'user'.
steps.push(
  ['end reason: an omitted reason is user', `${as(D)} select submit_set(${q(rec('end-default', 3, 1500, [0.15]))}) is not null; reset role; select end_reason from sets where client_set_id='end-default';`],
  ['end reason: tilt is stored', `${as(D)} select submit_set(${q({ ...rec('end-tilt', 3, 1500, [0.15]), endReason: 'tilt' })}) is not null; reset role; select end_reason from sets where client_set_id='end-tilt';`],
  ['end reason: an unknown reason is rejected (expect ERR)', `${as(D)} select submit_set(${q({ ...rec('end-bad', 3, 1500, [0.15]), endReason: 'shake' })}); reset role;`],
);

Object.assign(checks, {
  'end reason: an omitted reason is user': (r) => ok(r[r.length - 1][0].end_reason === 'user', JSON.stringify(r)),
  'end reason: tilt is stored': (r) => ok(r[r.length - 1][0].end_reason === 'tilt', JSON.stringify(r)),
});

// pg_cron wakes notify only when a drain has something to send or to expire.
const WK = '70000000-0000-4000-8000-00000000c0de';
const wakeRow = (key, col, val) => col
  ? `insert into private.notification_outbox (kind, user_id, dedupe_key, ${col}) values ('friend_request', '${WK}', '${key}', ${val});`
  : `insert into private.notification_outbox (kind, user_id, dedupe_key) values ('friend_request', '${WK}', '${key}');`;
steps.push(
  ['wake: setup a recipient with an empty outbox', `
    delete from private.notification_outbox;
    insert into auth.users values ('${WK}');
    ${as(WK)} insert into profiles(id, username, display_name, time_zone) values ('${WK}', 'wanda', 'Wanda', 'UTC'); reset role;
    insert into notification_prefs (user_id, quiet_start, quiet_end) values ('${WK}', '00:00', '00:00')
      on conflict (user_id) do update set quiet_start = excluded.quiet_start, quiet_end = excluded.quiet_end;
    select private.has_unsent_notifications() as wake;
  `],
  ['wake: a sendable row wakes, a sent one does not', `
    ${wakeRow('w-send')}
    select private.has_unsent_notifications() as wake;
    update private.notification_outbox set sent_at = now() where dedupe_key = 'w-send';
    select private.has_unsent_notifications() as wake;
  `],
  ['wake: failed, leased, not-yet-due and quiet-hour rows do not wake', `
    ${wakeRow('w-failed', 'failed_at', 'now()')}
    ${wakeRow('w-leased', 'leased_until', "now() + interval '5 minutes'")}
    ${wakeRow('w-later', 'not_before', "now() + interval '1 hour'")}
    select private.has_unsent_notifications() as wake;
    update notification_prefs set
      quiet_start = ((now() at time zone 'UTC') - interval '1 hour')::time,
      quiet_end = ((now() at time zone 'UTC') + interval '1 hour')::time
     where user_id = '${WK}';
    insert into private.notification_outbox (kind, user_id, dedupe_key) values ('daily_nudge', '${WK}', 'w-quiet');
    select private.has_unsent_notifications() as wake;
  `],
  ['wake: an expired lease wakes again', `
    update private.notification_outbox set leased_until = now() - interval '1 minute' where dedupe_key = 'w-leased';
    update notification_prefs set quiet_start = '00:00', quiet_end = '00:00' where user_id = '${WK}';
    select private.has_unsent_notifications() as wake;
    delete from private.notification_outbox where dedupe_key in ('w-leased', 'w-quiet');
  `],
  ['wake: a stale row wakes once, then expiry stops the wakes', `
    update notification_prefs set
      quiet_start = ((now() at time zone 'UTC') - interval '1 hour')::time,
      quiet_end = ((now() at time zone 'UTC') + interval '1 hour')::time
     where user_id = '${WK}';
    ${wakeRow('w-stale', 'created_at', "now() - interval '2 days'")}
    select private.has_unsent_notifications() as wake;
    select private.expire_notifications();
    select failed_at is not null as expired from private.notification_outbox where dedupe_key = 'w-stale';
    select private.has_unsent_notifications() as wake;
  `],
);

const wakes = (r) => r.filter((set) => set[0] && 'wake' in set[0]).map((set) => set[0].wake);
Object.assign(checks, {
  'wake: setup a recipient with an empty outbox': (r) => ok(JSON.stringify(wakes(r)) === '[false]', JSON.stringify(r)),
  'wake: a sendable row wakes, a sent one does not': (r) => ok(JSON.stringify(wakes(r)) === '[true,false]', JSON.stringify(wakes(r))),
  'wake: failed, leased, not-yet-due and quiet-hour rows do not wake': (r) => ok(JSON.stringify(wakes(r)) === '[false,false]', JSON.stringify(wakes(r))),
  'wake: an expired lease wakes again': (r) => ok(JSON.stringify(wakes(r)) === '[true]', JSON.stringify(wakes(r))),
  'wake: a stale row wakes once, then expiry stops the wakes': (r) => {
    ok(JSON.stringify(wakes(r)) === '[true,false]', JSON.stringify(wakes(r)));
    ok(r.find((set) => set[0] && 'expired' in set[0])[0].expired === true, 'not expired ' + JSON.stringify(r));
  },
});

steps.push(
  ['wake: a friend request still wakes during quiet hours', `
    update notification_prefs set
      quiet_start = ((now() at time zone 'UTC') - interval '1 hour')::time,
      quiet_end = ((now() at time zone 'UTC') + interval '1 hour')::time
     where user_id = '${WK}';
    insert into private.notification_outbox (kind, user_id, dedupe_key) values ('friend_request', '${WK}', 'w-social');
    select private.has_unsent_notifications() as wake;
    delete from private.notification_outbox where dedupe_key = 'w-social';
    update notification_prefs set quiet_start = '00:00', quiet_end = '00:00' where user_id = '${WK}';
  `],
  ['expire: no token fails after 2 hours; a token waits a day', `
    delete from private.notification_outbox where user_id = '${WK}';
    insert into private.notification_outbox (kind, user_id, dedupe_key, created_at)
      values ('friend_request', '${WK}', 'w-notoken', now() - interval '3 hours');
    insert into private.notification_outbox (kind, user_id, dedupe_key, created_at)
      values ('friend_request', '${ND}', 'w-hastoken', now() - interval '3 hours');
    select private.has_unsent_notifications() as wake;
    select private.expire_notifications();
    select
      (select failed_at is not null from private.notification_outbox where dedupe_key = 'w-notoken') as no_token_expired,
      (select failed_at is null and sent_at is null from private.notification_outbox where dedupe_key = 'w-hastoken') as token_kept;
    delete from private.notification_outbox where dedupe_key in ('w-notoken', 'w-hastoken');
  `],
  ['settle: two-arg still works and three-arg stores the copy', `
    insert into private.notification_outbox (kind, user_id, dedupe_key) values ('friend_request', '${WK}', 'settle-2');
    select public.settle_notifications(array[(select id from private.notification_outbox where dedupe_key = 'settle-2')], '{}'::bigint[]);
    select sent_at is not null as two_arg_sent, title is null as two_arg_no_copy
      from private.notification_outbox where dedupe_key = 'settle-2';
    insert into private.notification_outbox (kind, user_id, dedupe_key) values ('friend_request', '${WK}', 'settle-3');
    select public.settle_notifications(
      array[(select id from private.notification_outbox where dedupe_key = 'settle-3')],
      '{}'::bigint[],
      jsonb_build_array(jsonb_build_object(
        'id', (select id from private.notification_outbox where dedupe_key = 'settle-3'),
        'title', 'Friend request',
        'body', 'Wanda wants to be friends',
        'data', jsonb_build_object('url', 'pushupcounter://friends')
      ))
    );
    select title, body, data->>'url' as url, sent_at is not null as sent
      from private.notification_outbox where dedupe_key = 'settle-3';
  `],
  ['spec: accept and decline notify the other participants', `
    ${as(NA)} ${create('nacc', { kind: 'best_set', deadlineHours: 24 }, [NB, NC])} reset role;
    ${as(NB)} update challenge_participants set status = 'accepted' where challenge_id = ${ctx('nacc')}::uuid and user_id = '${NB}'; reset role;
    ${as(NC)} update challenge_participants set status = 'declined' where challenge_id = ${ctx('nacc')}::uuid and user_id = '${NC}'; reset role;
    select
      (select count(*)::int from private.notification_outbox where kind = 'invite_accepted' and challenge_id = ${ctx('nacc')}::uuid and user_id = '${NA}') as accepted_creator,
      (select count(*)::int from private.notification_outbox where kind = 'invite_accepted' and challenge_id = ${ctx('nacc')}::uuid and user_id = '${NC}') as accepted_other,
      (select count(*)::int from private.notification_outbox where kind = 'invite_accepted' and challenge_id = ${ctx('nacc')}::uuid and user_id = '${NB}') as accepted_actor,
      (select count(*)::int from private.notification_outbox where kind = 'invite_declined' and challenge_id = ${ctx('nacc')}::uuid and user_id = '${NA}') as declined_creator,
      (select count(*)::int from private.notification_outbox where kind = 'invite_declined' and challenge_id = ${ctx('nacc')}::uuid and user_id = '${NB}') as declined_other,
      (select count(*)::int from private.notification_outbox where kind = 'invite_declined' and challenge_id = ${ctx('nacc')}::uuid and user_id = '${NC}') as declined_actor;
  `],
  ['spec: a window reminder still reaches someone who already has reps', `
    ${as(NA)} ${create('nrem', remWin, [NB])} reset role;
    ${as(NB)} update challenge_participants set status = 'accepted' where challenge_id = ${ctx('nrem')}::uuid and user_id = '${NB}'; reset role;
    ${solo('nrem-na', 8, NA, { start: Date.now() - 19 * 3600 * 1000 })}
    select finalize_challenges();
    select
      (select count(*)::int from private.notification_outbox where kind = 'challenge_reminder' and challenge_id = ${ctx('nrem')}::uuid and user_id = '${NA}') as with_reps,
      (select count(*)::int from private.notification_outbox where kind = 'challenge_reminder' and challenge_id = ${ctx('nrem')}::uuid and user_id = '${NB}') as still_open;
  `],
  ['spec: halfway through a window is measured from the window start', `
    ${as(NA)} ${create('nhalf', halfWin, [NB])} reset role;
    ${as(NB)} update challenge_participants set status = 'accepted' where challenge_id = ${ctx('nhalf')}::uuid and user_id = '${NB}'; reset role;
    select finalize_challenges();
    select
      (select count(*)::int from private.notification_outbox where kind = 'challenge_reminder_half' and challenge_id = ${ctx('nhalf')}::uuid) as half_n,
      (select count(*)::int from private.notification_outbox where kind = 'challenge_reminder' and challenge_id = ${ctx('nhalf')}::uuid) as two_hour_n;
  `],
  ['spec: an expired challenge tells the invitee', `
    ${as(NA)} ${create('nexp', { kind: 'best_set', deadlineHours: 24 }, [NB])} reset role;
    update challenges
       set created_at = now() - interval '25 hours',
           starts_at = now() - interval '25 hours',
           ends_at = now() - interval '1 minute',
           invite_expires_at = now() - interval '1 minute'
     where id = ${ctx('nexp')}::uuid;
    select set_config('request.jwt.claim.sub', '', false);
    select finalize_challenges();
    select status as challenge_status from challenges where id = ${ctx('nexp')}::uuid;
    select
      (select count(*)::int from private.notification_outbox where kind = 'challenge_expired' and challenge_id = ${ctx('nexp')}::uuid and user_id = '${NA}') as creator_n,
      (select count(*)::int from private.notification_outbox where kind = 'challenge_expired' and challenge_id = ${ctx('nexp')}::uuid and user_id = '${NB}') as invitee_n;
  `],
);

Object.assign(checks, {
  'wake: a friend request still wakes during quiet hours': (r) => ok(wakes(r).slice(-1)[0] === true, JSON.stringify(wakes(r))),
  'expire: no token fails after 2 hours; a token waits a day': (r) => {
    const row = r.find((set) => set[0] && 'no_token_expired' in set[0])[0];
    ok(row.no_token_expired === true && row.token_kept === true, 'expire ' + JSON.stringify(row));
  },
  'settle: two-arg still works and three-arg stores the copy': (r) => {
    const two = r.find((set) => set[0] && 'two_arg_sent' in set[0])[0];
    const three = r.find((set) => set[0] && 'title' in set[0] && set[0].title === 'Friend request')[0];
    ok(two.two_arg_sent === true && two.two_arg_no_copy === true, 'two-arg ' + JSON.stringify(two));
    ok(three.title === 'Friend request' && three.body === 'Wanda wants to be friends' && three.url === 'pushupcounter://friends' && three.sent === true, 'three-arg ' + JSON.stringify(three));
  },
  'spec: accept and decline notify the other participants': (r) => {
    const row = r[r.length - 1][0];
    ok(row.accepted_creator === 1 && row.accepted_other === 1 && row.accepted_actor === 0, 'accepted ' + JSON.stringify(row));
    ok(row.declined_creator === 1 && row.declined_other === 1 && row.declined_actor === 0, 'declined ' + JSON.stringify(row));
  },
  'spec: a window reminder still reaches someone who already has reps': (r) => {
    const row = r[r.length - 1][0];
    ok(row.with_reps === 1 && row.still_open === 1, 'window reminder ' + JSON.stringify(row));
  },
  'spec: halfway through a window is measured from the window start': (r) => {
    const row = r[r.length - 1][0];
    ok(row.half_n === 2 && row.two_hour_n === 0, 'half window ' + JSON.stringify(row));
  },
  'spec: an expired challenge tells the invitee': (r) => {
    const status = r.find((set) => set[0] && 'challenge_status' in set[0])[0];
    const row = r.find((set) => set[0] && 'invitee_n' in set[0])[0];
    ok(status.challenge_status === 'expired', 'status ' + JSON.stringify(status));
    ok(row.creator_n === 1 && row.invitee_n === 1, 'expired ' + JSON.stringify(row));
  },
});

// Delete set (Set details): the app deletes the user's own solo set by SessionRecord id.
// RLS allows only your own sets outside challenges; reps and traces cascade; totals follow.
const DA = 'dddddddd-0001-4ddd-8ddd-dddddddddddd', DB = 'dddddddd-0002-4ddd-8ddd-dddddddddddd';
const delSet = (user, id) =>
  `${as(user)} with d as (delete from sets where user_id = '${user}' and client_set_id = '${id}' and challenge_id is null returning 1) select count(*)::int as deleted from d; reset role;`;
const totals = `${as(DA)} select (public.my_progress()->>'lifetimeReps')::int as lifetime,
  (select (r->>'reps')::int from jsonb_array_elements(public.my_league()->'total') r where r->>'userId' = '${DA}') as league; reset role;`;
steps.push(
  ['delete: setup two friends with sets', `insert into auth.users values ('${DA}'),('${DB}');
    ${as(DA)} insert into profiles(id,username) values ('${DA}','delta'); reset role;
    ${as(DB)} insert into profiles(id,username) values ('${DB}','echo'); reset role;
    ${as(DA)} select send_friend_request('echo'); reset role; ${as(DB)} select respond_friend_request('${DA}', true); reset role;
    ${solo('del-1', 10, DA)} ${solo('del-2', 5, DA)} ${solo('del-b', 4, DB)}
    ${totals}`],
  ['delete: a friend cannot delete your set', delSet(DB, 'del-1')],
  ['delete: you delete your own solo set', `${delSet(DA, 'del-1')}
    select count(*)::int as sets from sets where client_set_id = 'del-1';
    select count(*)::int as orphans from reps r where not exists (select 1 from sets s where s.id = r.set_id);
    ${totals}`],
  ['delete: deleting again is a no-op', delSet(DA, 'del-1')],
  ['delete: a tombstone is kept after the row is gone', `${as(DA)} select count(*)::int as tombs from deleted_sets where user_id = '${DA}' and client_set_id = 'del-1'; reset role;`],
  ['delete: re-uploading a tombstoned set is rejected (expect ERR)', `${as(DA)} select submit_set(${q(rec('del-1', 10, 1500, [0.15]))}); reset role;`],
  ['delete: the rejected upload did not come back', `select count(*)::int as sets from sets where client_set_id = 'del-1'; ${totals}`],
  ['delete: a friend cannot write your tombstone (expect ERR)', `${as(DB)} insert into deleted_sets(user_id, client_set_id) values ('${DA}', 'del-2'); reset role;`],
  ['delete: delete_set on a never-uploaded id writes a tombstone', `${as(DA)} select public.delete_set('del-never'); select count(*)::int as tombs from deleted_sets where user_id = '${DA}' and client_set_id = 'del-never'; reset role;`],
  ['delete: uploading that never-uploaded id is rejected (expect ERR)', `${as(DA)} select public.submit_set(${q(rec('del-never', 3, 1500, [0.15]))}); reset role;`],
  ['delete: a challenge set cannot be tombstoned or deleted', `
    ${as(DA)} ${create('c-del', { kind: 'best_set', deadlineHours: 24 }, [DB])} reset role;
    ${solo('del-ch', 6, DA)} ${link('del-ch', 6, 'c-del', DA)}
    ${as(DA)} select public.delete_set('del-ch');
    select (challenge_id is not null) as kept from sets where client_set_id = 'del-ch';
    select count(*)::int as tombs from deleted_sets where client_set_id = 'del-ch'; reset role;`],
  ['delete: a direct insert of a challenge tombstone is rejected (expect ERR)', `${as(DA)} insert into deleted_sets(user_id, client_set_id) values ('${DA}', 'del-ch'); reset role;`],
);
Object.assign(checks, {
  'delete: setup two friends with sets': (r) => {
    const t = r[r.length - 1][0];
    ok(t.lifetime === 15 && t.league === 15, 'totals before ' + JSON.stringify(t));
  },
  'delete: a friend cannot delete your set': (r) => ok(r[0][0].deleted === 0, 'friend deleted ' + JSON.stringify(r)),
  'delete: you delete your own solo set': (r) => {
    ok(r[0][0].deleted === 1, 'deleted ' + JSON.stringify(r[0]));
    ok(r[1][0].sets === 0 && r[2][0].orphans === 0, 'cascade ' + JSON.stringify(r.slice(1, 3)));
    const t = r[3][0];
    ok(t.lifetime === 5 && t.league === 5, 'totals after ' + JSON.stringify(t));
  },
  'delete: deleting again is a no-op': (r) => ok(r[0][0].deleted === 0, 'again ' + JSON.stringify(r)),
  'delete: a tombstone is kept after the row is gone': (r) => ok(r[0][0].tombs === 1, 'tombstone ' + JSON.stringify(r)),
  'delete: the rejected upload did not come back': (r) => {
    ok(r[0][0].sets === 0, 'resurrected ' + JSON.stringify(r[0]));
    const t = r[1][0];
    ok(t.lifetime === 5 && t.league === 5, 'totals after reject ' + JSON.stringify(t));
  },
  'delete: delete_set on a never-uploaded id writes a tombstone': (r) => ok(r[1][0].tombs === 1, 'tombstone ' + JSON.stringify(r)),
  'delete: a challenge set cannot be tombstoned or deleted': (r) => {
    const kept = r.find((set) => set[0] && 'kept' in set[0])[0];
    const tombs = r.find((set) => set[0] && 'tombs' in set[0])[0];
    ok(kept.kept === true, 'challenge set deleted ' + JSON.stringify(kept));
    ok(tombs.tombs === 0, 'challenge tombstone ' + JSON.stringify(tombs));
  },
});

const IA='1a1a1a1a-1a1a-4a1a-8a1a-1a1a1a1a1a1a', IB='2b2b2b2b-2b2b-4b2b-8b2b-2b2b2b2b2b2b', IC='3c3c3c3c-3c3c-4c3c-8c3c-3c3c3c3c3c3c', ID='4d4d4d4d-4d4d-4d4d-8d4d-4d4d4d4d4d4d', IE='5e5e5e5e-5e5e-4e5e-8e5e-5e5e5e5e5e5e';
const keep = `select set_config('t.code', coalesce((select code from friend_invite_links where user_id='${IA}' and revoked_at is null), ''), false);`;
const icode = () => `current_setting('t.code')`;
const ifriends = (a, b) => `(select status from friendships where user_low=least('${a}'::uuid,'${b}'::uuid) and user_high=greatest('${a}'::uuid,'${b}'::uuid))`;
steps.push(
  ['invite: setup people', `insert into auth.users values ('${IA}'),('${IB}'),('${IC}'),('${ID}'),('${IE}');
    ${as(IA)} insert into profiles(id,username,display_name) values ('${IA}','inviter','Ivy'); reset role;
    ${as(IB)} insert into profiles(id,username) values ('${IB}','joiner'); reset role;
    ${as(IC)} insert into profiles(id,username) values ('${IC}','blocker'); reset role;
    ${as(ID)} insert into profiles(id,username) values ('${ID}','pender'); reset role;`],
  ['invite: anon cannot make a link (expect ERR)', `select set_config('request.jwt.claim.sub','',false); set role anon; select my_friend_invite(); reset role;`],
  ['invite: no username yet (expect ERR)', `${as(IE)} select my_friend_invite(); reset role;`],
  ['invite: my link is made once and kept', `${as(IA)} select my_friend_invite() a; select my_friend_invite() b; reset role; ${keep} select count(*)::int n from friend_invite_links where user_id='${IA}';`],
  ['invite: people cannot read the links table (expect ERR)', `${as(IB)} select count(*) from friend_invite_links; reset role;`],
  ['invite: anon preview shows who it is from', `select set_config('request.jwt.claim.sub','',false); set role anon; select friend_invite_preview(${icode(IA)}) p; reset role;`],
  ['invite: preview is case and space tolerant', `${as(IB)} select friend_invite_preview(' ' || upper(${icode(IA)}) || ' ') p; reset role;`],
  ['invite: preview of your own link', `${as(IA)} select friend_invite_preview(${icode(IA)}) p; reset role;`],
  ['invite: unknown code is invalid', `select set_config('request.jwt.claim.sub','',false); set role anon; select friend_invite_preview('zzzzzzzz') a, friend_invite_preview(null) b, friend_invite_preview('x') c; reset role;`],
  ['invite: redeeming makes friends at once and tells the inviter', `${as(IB)} select redeem_friend_invite(${icode(IA)}) r; reset role; select ${ifriends(IA, IB)} s, ${outbox('friend_joined', IA)}::int joined, ${outbox('friend_accepted', IB)}::int acc, ${outbox('friend_request', IA)}::int req;`],
  ['invite: redeeming again says already', `${as(IB)} select redeem_friend_invite(${icode(IA)}) r; select friend_invite_preview(${icode(IA)}) p; reset role; select ${outbox('friend_joined', IA)}::int joined;`],
  ['invite: your own link', `${as(IA)} select redeem_friend_invite(${icode(IA)}) r; reset role;`],
  ['invite: a pending request is replaced without an extra push', `${as(ID)} select send_friend_request('inviter'); reset role; ${as(ID)} select redeem_friend_invite(${icode(IA)}) r; reset role; select ${ifriends(IA, ID)} s, ${outbox('friend_accepted', ID)}::int acc_d, ${outbox('friend_accepted', IA)}::int acc_a, ${outbox('friend_joined', IA)}::int joined;`],
  ['invite: a block reads as invalid both ways', `${as(IC)} select block_user('${IA}'); reset role; ${as(IC)} select friend_invite_preview(${icode(IA)}) p; reset role; ${as(IA)} select my_friend_invite(); reset role;`],
  ['invite: blocked person cannot redeem (expect ERR)', `${as(IC)} select redeem_friend_invite(${icode(IA)}); reset role;`],
  ['invite: reset turns the old code off', `select set_config('t.old', ${icode(IA)}, false); ${as(IA)} select reset_friend_invite() n; reset role; ${keep} select (select count(*)::int from friend_invite_links where user_id='${IA}' and revoked_at is null) live, ${icode(IA)} <> current_setting('t.old') changed; select set_config('request.jwt.claim.sub','',false); set role anon; select friend_invite_preview(current_setting('t.old')) old_p; reset role;`],
  ['invite: an old code cannot be redeemed (expect ERR)', `${as(IE)} insert into profiles(id,username) values ('${IE}','late'); reset role; ${as(IE)} select redeem_friend_invite(current_setting('t.old')); reset role;`],
  ['invite: friends stay friends after a reset', `select ${ifriends(IA, IB)} s;`],
  ['invite: resets are limited per day (expect ERR)', `update app_settings set value='{"resets_per_day": 2, "adds_per_day": 1}' where key='friend_invites'; ${as(IA)} select reset_friend_invite(); reset role;`],
  ['invite: adds are limited per day (expect ERR)', `insert into private.friend_invite_redemptions (code, inviter_id, user_id) values (${icode(IA)}, '${IA}', '${IE}'); ${as(IE)} select redeem_friend_invite(${icode(IA)}); reset role;`],
  ['invite: deleting the inviter removes the link', `update app_settings set value='{"resets_per_day": 10, "adds_per_day": 30}' where key='friend_invites'; select set_config('t.cur', ${icode(IA)}, false); ${as(IA)} select delete_my_account(); reset role; select count(*)::int n from friend_invite_links where user_id='${IA}'; select set_config('request.jwt.claim.sub','',false); set role anon; select friend_invite_preview(current_setting('t.cur')) p; reset role;`],
);
Object.assign(checks, {
  'invite: my link is made once and kept': (r) => {
    ok(/^[abcdefghjkmnpqrstuvwxyz23456789]{8}$/.test(r[0][0].a), 'code ' + JSON.stringify(r[0]));
    ok(r[1][0].b === r[0][0].a, 'same code');
    ok(r[2][0].n === 1, 'one row ' + JSON.stringify(r[2]));
  },
  'invite: anon preview shows who it is from': (r) => {
    const p = r[0][0].p;
    ok(p.status === 'ok' && p.inviter.username === 'inviter' && p.inviter.displayName === 'Ivy', 'preview ' + JSON.stringify(p));
    ok(!('userId' in p.inviter), 'anon sees no user id ' + JSON.stringify(p));
  },
  'invite: preview is case and space tolerant': (r) => ok(r[0][0].p.status === 'ok' && r[0][0].p.inviter.userId === IA, 'preview ' + JSON.stringify(r)),
  'invite: preview of your own link': (r) => ok(r[0][0].p.status === 'own', 'own ' + JSON.stringify(r)),
  'invite: unknown code is invalid': (r) => {
    const x = r[0][0];
    ok(x.a.status === 'invalid' && x.b.status === 'invalid' && x.c.status === 'invalid' && !x.a.inviter, 'invalid ' + JSON.stringify(x));
  },
  'invite: redeeming makes friends at once and tells the inviter': (r) => {
    ok(r[0][0].r === 'added', 'result ' + JSON.stringify(r[0]));
    const x = r[1][0];
    ok(x.s === 'accepted' && x.joined === 1 && x.acc === 0 && x.req === 0, 'state ' + JSON.stringify(x));
  },
  'invite: redeeming again says already': (r) => {
    ok(r[0][0].r === 'already', 'again ' + JSON.stringify(r[0]));
    ok(r[1][0].p.status === 'friends', 'preview ' + JSON.stringify(r[1]));
    ok(r[2][0].joined === 1, 'one push ' + JSON.stringify(r[2]));
  },
  'invite: your own link': (r) => ok(r[0][0].r === 'own', 'own ' + JSON.stringify(r)),
  'invite: a pending request is replaced without an extra push': (r) => {
    ok(r[1][0].r === 'added', 'result ' + JSON.stringify(r));
    const x = r[2][0];
    ok(x.s === 'accepted' && x.acc_d === 0 && x.acc_a === 0 && x.joined === 2, 'state ' + JSON.stringify(x));
  },
  'invite: a block reads as invalid both ways': (r) => ok(r[1][0].p.status === 'invalid' && !r[1][0].p.inviter, 'blocked ' + JSON.stringify(r)),
  'invite: reset turns the old code off': (r) => {
    ok(/^[a-z2-9]{8}$/.test(r[0][0].n), 'new ' + JSON.stringify(r[0]));
    ok(r[1][0].live === 1 && r[1][0].changed === true, 'live ' + JSON.stringify(r[1]));
    ok(r[2][0].old_p.status === 'invalid', 'old ' + JSON.stringify(r[2]));
  },
  'invite: friends stay friends after a reset': (r) => ok(r[0][0].s === 'accepted', 'kept ' + JSON.stringify(r)),
  'invite: deleting the inviter removes the link': (r) => {
    ok(r[1][0].n === 0, 'rows ' + JSON.stringify(r[1]));
    ok(r[2][0].p.status === 'invalid', 'preview ' + JSON.stringify(r[1]));
  },
});


steps.push(
  ['open: a 7-day challenge starts at local midnight and stays open until it ends', `
    ${as(A)} update profiles set time_zone = 'America/New_York' where id = '${A}'; reset role;
    ${as(A)} ${create('odur', { kind: 'total', durationDays: 7 }, [B])} reset role;
    select
      duration_days,
      window_unit::text as window_unit,
      (invite_expires_at > now() + interval '2 days 23 hours' and invite_expires_at < now() + interval '3 days 1 hour') as invite_in_3_days,
      (invite_expires_at < ends_at) as invite_before_end,
      (starts_at = date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York') as from_midnight,
      (ends_at = starts_at + interval '7 days') as seven_days
      from challenges where id = ${ctx('odur')}::uuid;
  `],
  ['open: a week window maps to 7 days', `
    ${as(A)} ${create('oweek', { kind: 'total', window: 'week' }, [B])} reset role;
    select duration_days, window_unit::text as window_unit,
      (ends_at = starts_at + interval '7 days') as seven_days
      from challenges where id = ${ctx('oweek')}::uuid;
  `],
  ['open: a 3-day length is rejected (expect ERR)', `${as(A)} select create_challenge(${q({ kind: 'total', durationDays: 3, friendIds: [B] })}); reset role;`],
  ['open: a leading most-reps row stays on the action list', `
    ${as(B)} update challenge_participants set status='accepted' where challenge_id=${ctx('odur')}::uuid and user_id='${B}'; reset role;
    ${solo('open-lead-a', 8, A)}
    ${as(A)} select
      (select count(*) from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('odur')}) as n,
      (select x->>'canDoPushUps' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('odur')}) as can_do,
      (select x->>'isMyTurn' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('odur')}) as my_turn,
      (select x->>'statusKey' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('odur')}) as status_key,
      (select x->>'title' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('odur')}) as title
    ; reset role;
  `],
  ['open: a tie for the lead still lets you add reps', `
    ${as(A)} ${create('otie', { kind: 'total', durationDays: 7 }, [B])} reset role;
    ${as(B)} update challenge_participants set status='accepted' where challenge_id=${ctx('otie')}::uuid and user_id='${B}'; reset role;
    update challenges set starts_at = now(), ends_at = now() + interval '7 days', invite_expires_at = now() + interval '7 days'
      where id=${ctx('otie')}::uuid;
    ${solo('open-tie-a', 8, A)}
    ${solo('open-tie-b', 8, B)}
    ${placeSet('open-tie-a', 'otie', "interval '1 second'")}
    ${placeSet('open-tie-b', 'otie', "interval '1 second'")}
    ${as(A)} select
      (select x->>'canDoPushUps' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('otie')}) as can_do,
      (select x->>'isMyTurn' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('otie')}) as my_turn,
      (select x->>'statusKey' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('otie')}) as status_key,
      (select (x->>'myValidReps')::int from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('otie')}) as a_reps,
      (select (x->>'leaderReps')::int from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('otie')}) as leader_reps
    ; reset role;
  `],
  ['open: a team goal in the window is an action', `
    ${as(A)} ${create('oteam', { kind: 'team', durationDays: 7, targetReps: 1000 }, [B])} reset role;
    ${as(B)} update challenge_participants set status='accepted' where challenge_id=${ctx('oteam')}::uuid and user_id='${B}'; reset role;
    ${as(A)} select
      (select x->>'canDoPushUps' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('oteam')}) as can_do,
      (select x->>'isMyTurn' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('oteam')}) as my_turn,
      (select x->>'statusKey' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('oteam')}) as status_key,
      (select x->>'ctaType' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('oteam')}) as cta_type,
      (select (x->>'sortRank')::int from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('oteam')}) as sort_rank
    ; reset role;
  `],
  ['open: an invite to accept is an action even without a set', `
    ${as(A)} ${create('oinv', { kind: 'best_set', deadlineHours: 24 }, [B])} reset role;
    ${as(B)} select
      (select x->>'canDoPushUps' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('oinv')}) as can_do,
      (select x->>'needsResponse' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('oinv')}) as needs,
      (select x->>'isMyTurn' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('oinv')}) as my_turn,
      (select x->>'ctaType' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('oinv')}) as cta_type,
      (select x->>'statusKey' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('oinv')}) as status_key
    ; reset role;
  `],
  ['open: after a best set you wait on the other person', `
    ${as(B)} update challenge_participants set status='accepted' where challenge_id=${ctx('oinv')}::uuid and user_id='${B}'; reset role;
    ${link('open-best-a', 6, 'oinv', A)}
    ${as(A)} select
      (select x->>'canDoPushUps' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('oinv')}) as can_do,
      (select x->>'isMyTurn' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('oinv')}) as my_turn,
      (select x->>'statusKey' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('oinv')}) as status_key
    ; reset role;
  `],
  ['open: leave forfeits; cancel is only while pending', `
    ${as(A)} ${create('oleave', { kind: 'total', durationDays: 7 }, [B])} reset role;
    ${as(B)} update challenge_participants set status='accepted' where challenge_id=${ctx('oleave')}::uuid and user_id='${B}'; reset role;
    ${as(B)} select leave_challenge(${ctx('oleave')}::uuid); reset role;
    select status as b_status from challenge_participants where challenge_id=${ctx('oleave')}::uuid and user_id='${B}';
    ${as(A)} ${create('opend', { kind: 'best_set' }, [B])} reset role;
    ${as(A)} select cancel_challenge(${ctx('opend')}::uuid); reset role;
    select status as cancelled_status from challenges where id=${ctx('opend')}::uuid;
  `],
  ['open: cancel after it starts is rejected (expect ERR)', `
    ${as(A)} select cancel_challenge(${ctx('oleave')}::uuid); reset role;
  `],
  ['open: declined invites are omitted from the record', `
    ${as(A)} ${create('odecl', { kind: 'best_set' }, [B])} reset role;
    ${as(B)} update challenge_participants set status='declined' where challenge_id=${ctx('odecl')}::uuid and user_id='${B}'; reset role;
    ${as(A)} select
      (my_challenge_record()->>'declined')::int as declined,
      (select count(*) from jsonb_array_elements(coalesce(my_challenge_record()->'friends', '[]'::jsonb)) f
        where f->>'userId' = '${B}' and (f->>'lastOutcome') = 'declined') as declined_friend_rows
    ; reset role;
    select count(*) as b_declined
      from private.challenge_record_events e
     where e.challenge_id = ${ctx('odecl')}::uuid and e.user_id = '${B}' and e.outcome = 'declined';
  `],
  ['open: friend record still reports a last-30-days score', `
    ${as(A)} select
      (friend_challenge_record('${B}')->>'played')::int as played,
      jsonb_typeof(friend_challenge_record('${B}')->'recent') as recent_type,
      friend_challenge_record('${B}') ? 'wins' as has_wins,
      friend_challenge_record('${B}') ? 'periodFrom' as has_period
    ; reset role;
  `],
  ['open: challenge_record_periods lists default last 30 days and all time', `
    ${as(A)} select
      jsonb_array_length(challenge_record_periods()) as n,
      challenge_record_periods()->0->>'key' as first_key,
      (challenge_record_periods()->0->>'isDefault')::boolean as first_default,
      challenge_record_periods()->0->>'label' as first_label,
      (select p->>'key' from jsonb_array_elements(challenge_record_periods()) p where (p->>'isDefault')::boolean limit 1) as default_key,
      (select p->>'from' is not null from jsonb_array_elements(challenge_record_periods()) p where p->>'key' = 'last_30_days') as has_from,
      (select p->>'from' from jsonb_array_elements(challenge_record_periods()) p where p->>'key' = 'all_time') as all_from,
      (select (p->>'to') is not null from jsonb_array_elements(challenge_record_periods()) p where p->>'key' = 'this_year') as year_to
    ; reset role;
  `],
  ['open: a finished most-reps detail uses a result title and head-to-head layout', `
    ${as(A)} select
      c->>'resultTitle' as result_title,
      c->>'detailLayout' as layout,
      (c->>'resultCrowned')::boolean as crowned,
      c->>'myOutcome' as outcome,
      (c->>'needsResponse')::boolean as needs_response,
      c->>'status' as status
      from jsonb_array_elements(my_challenges('11111111-1111-4111-8111-111111111111'::uuid)) c;
    reset role;
  `],
  ['open: rematch_defaults prefills a finished best set', `
    ${as(A)} select
      rematch_defaults('11111111-1111-4111-8111-111111111111'::uuid)->>'kind' as kind,
      rematch_defaults('11111111-1111-4111-8111-111111111111'::uuid)->>'durationS' as duration_s,
      (rematch_defaults('11111111-1111-4111-8111-111111111111'::uuid)->>'deadlineHours')::int as deadline_hours,
      rematch_defaults('11111111-1111-4111-8111-111111111111'::uuid)->'friendIds' as friend_ids,
      rematch_defaults('11111111-1111-4111-8111-111111111111'::uuid)->>'kindLabel' as kind_label,
      rematch_defaults('11111111-1111-4111-8111-111111111111'::uuid)->>'lengthLabel' as length_label
    ; reset role;
  `],
  ['open: rematch_defaults is only for participants (expect ERR)', `
    ${as(C)} select rematch_defaults('11111111-1111-4111-8111-111111111111'::uuid); reset role;
  `],
  ['open: rematch_defaults prefills most reps, a leftover week, a streak, and a team goal', `
    ${as(A)}
    ${create('rmtot', { kind: 'total', durationDays: 14 }, [B])}
    ${create('rmweek', { kind: 'total', durationDays: 7 }, [B])}
    ${create('rmteam', { kind: 'team', durationDays: 30, targetReps: 1000 }, [B])}
    reset role;
    update challenges set duration_days = null, window_unit = 'week' where id = ${ctx('rmweek')}::uuid;
    ${as(A)} select
      rematch_defaults(${ctx('rmtot')}::uuid)->>'kind' as tot_kind,
      (rematch_defaults(${ctx('rmtot')}::uuid)->>'durationDays')::int as tot_days,
      rematch_defaults(${ctx('rmtot')}::uuid)->'friendIds' as tot_friends,
      rematch_defaults(${ctx('rmtot')}::uuid)->>'lengthLabel' as tot_label,
      (rematch_defaults(${ctx('rmweek')}::uuid)->>'durationDays')::int as week_days,
      rematch_defaults(${ctx('stk')}::uuid)->>'kind' as stk_kind,
      (rematch_defaults(${ctx('stk')}::uuid)->>'streakDays')::int as stk_days,
      rematch_defaults(${ctx('rmteam')}::uuid)->>'kind' as team_kind,
      (rematch_defaults(${ctx('rmteam')}::uuid)->>'durationDays')::int as team_days,
      (rematch_defaults(${ctx('rmteam')}::uuid)->>'targetReps')::int as team_target,
      rematch_defaults(${ctx('rmteam')}::uuid)->>'kindLabel' as team_label
    ; reset role;
  `],
  ['open: rematch_defaults omits a declined invite and keeps a forfeit', `
    ${as(A)} ${create('rmdecl', { kind: 'total', durationDays: 1 }, [B])} reset role;
    ${as(B)} update challenge_participants set status = 'declined', responded_at = now()
      where challenge_id = ${ctx('rmdecl')}::uuid and user_id = '${B}'; reset role;
    ${as(A)} select
      jsonb_array_length(rematch_defaults(${ctx('rmdecl')}::uuid)->'friendIds') as declined_n,
      jsonb_array_length(rematch_defaults(${ctx('oleave')}::uuid)->'friendIds') as forfeit_n,
      rematch_defaults(${ctx('oleave')}::uuid)->'friendIds' as forfeit_friends
    ; reset role;
  `],
);
Object.assign(checks, {
  'open: a 7-day challenge starts at local midnight and stays open until it ends': (r) => {
    const x = r[0][0];
    ok(Number(x.duration_days) === 7 && x.window_unit == null && x.invite_in_3_days === true && x.invite_before_end === true && x.from_midnight === true && x.seven_days === true, 'duration ' + JSON.stringify(x));
  },
  'open: a week window maps to 7 days': (r) => {
    const x = r[0][0];
    ok(Number(x.duration_days) === 7 && x.window_unit == null && x.seven_days === true, 'week map ' + JSON.stringify(x));
  },
  'open: a leading most-reps row stays on the action list': (r) => {
    const x = r.find((row) => row[0] && 'can_do' in row[0])[0];
    ok(Number(x.n) === 1 && x.can_do === 'true' && x.my_turn === 'true' && x.status_key === 'you_lead' && x.title === 'Most reps · 7 days', 'lead ' + JSON.stringify(x));
  },
  'open: a tie for the lead still lets you add reps': (r) => {
    const x = r.find((row) => row[0] && 'can_do' in row[0])[0];
    ok(Number(x.a_reps) === 8 && Number(x.leader_reps) === 8 && x.can_do === 'true' && x.my_turn === 'true' && x.status_key === 'tied', 'tie ' + JSON.stringify(x));
  },
  'open: a team goal in the window is an action': (r) => {
    const x = r.find((row) => row[0] && 'can_do' in row[0])[0];
    ok(x.can_do === 'true' && x.my_turn === 'true' && x.status_key === 'contribute' && x.cta_type === 'start_set' && Number(x.sort_rank) === 1, 'team ' + JSON.stringify(x));
  },
  'open: an invite to accept is an action even without a set': (r) => {
    const x = r.find((row) => row[0] && 'can_do' in row[0])[0];
    ok(x.can_do === 'false' && x.needs === 'true' && x.my_turn === 'true' && x.cta_type === 'accept_decline' && x.status_key === 'invited_you', 'invite ' + JSON.stringify(x));
  },
  'open: after a best set you wait on the other person': (r) => {
    const x = r.find((row) => row[0] && 'can_do' in row[0])[0];
    ok(x.can_do === 'false' && x.my_turn === 'false' && x.status_key === 'waiting_on', 'wait ' + JSON.stringify(x));
  },
  'open: leave forfeits; cancel is only while pending': (r) => {
    const left = r.find((x) => x[0] && 'b_status' in x[0])[0];
    const st = r.find((x) => x[0] && 'cancelled_status' in x[0])[0];
    ok(left.b_status === 'forfeited', 'leave ' + JSON.stringify(left));
    ok(st.cancelled_status === 'cancelled', 'cancel ' + JSON.stringify(st));
  },
  'open: declined invites are omitted from the record': (r) => {
    const rec = r.find((row) => row[0] && 'declined' in row[0])[0];
    const ev = r.find((row) => row[0] && 'b_declined' in row[0])[0];
    ok(Number(rec.declined) === 0 && Number(rec.declined_friend_rows) === 0 && Number(ev.b_declined) === 1, 'omit ' + JSON.stringify({ rec, ev }));
  },
  'open: friend record still reports a last-30-days score': (r) => {
    const x = r.find((row) => row[0] && 'played' in row[0])[0];
    ok(Number(x.played) >= 0 && x.recent_type === 'array' && x.has_wins === true && x.has_period === true, 'friend rec ' + JSON.stringify(x));
  },
  'open: challenge_record_periods lists default last 30 days and all time': (r) => {
    const x = r[0][0];
    ok(Number(x.n) === 7 && x.first_key === 'last_30_days' && x.first_default === true && x.first_label === 'Last 30 days' && x.default_key === 'last_30_days' && x.has_from === true && x.all_from != null && x.year_to === true, 'periods ' + JSON.stringify(x));
  },
  'open: a finished most-reps detail uses a result title and head-to-head layout': (r) => {
    const x = r.find((row) => row[0] && 'result_title' in row[0])[0];
    ok(x.result_title === 'You won' && x.layout === 'head_to_head' && x.crowned === true && x.outcome === 'win' && x.needs_response === false, 'detail ' + JSON.stringify(x));
  },
  'open: rematch_defaults prefills a finished best set': (r) => {
    const x = r.find((row) => row[0] && 'deadline_hours' in row[0])[0];
    const ids = x.friend_ids;
    ok(x.kind === 'best_set' && x.duration_s == null && Number(x.deadline_hours) === 24 && x.kind_label === 'Best set' && x.length_label === '1 day' && Array.isArray(ids) && ids.length === 1 && ids[0] === B, 'best set ' + JSON.stringify(x));
  },
  'open: rematch_defaults prefills most reps, a leftover week, a streak, and a team goal': (r) => {
    const x = r.find((row) => row[0] && 'tot_kind' in row[0])[0];
    ok(x.tot_kind === 'total' && Number(x.tot_days) === 14 && Array.isArray(x.tot_friends) && x.tot_friends.length === 1 && x.tot_friends[0] === B && x.tot_label === '14 days', 'total ' + JSON.stringify(x));
    ok(Number(x.week_days) === 7, 'week ' + JSON.stringify(x));
    ok(x.stk_kind === 'streak' && Number(x.stk_days) === 7, 'streak ' + JSON.stringify(x));
    ok(x.team_kind === 'team' && Number(x.team_days) === 30 && Number(x.team_target) === 1000 && x.team_label === 'Team goal', 'team ' + JSON.stringify(x));
  },
  'open: rematch_defaults omits a declined invite and keeps a forfeit': (r) => {
    const x = r.find((row) => row[0] && 'declined_n' in row[0])[0];
    ok(Number(x.declined_n) === 0 && Number(x.forfeit_n) === 1 && Array.isArray(x.forfeit_friends) && x.forfeit_friends[0] === B, 'invitees ' + JSON.stringify(x));
  },
});


// Coverage of leave, records, rematch edges, sort, and invite-link rules.
// Record fixtures are stamped into isolated periods so the rest of the suite
// does not change the counts.
const MARCH_FROM = '2025-03-01T00:00:00+00';
const MARCH_TO = '2025-04-01T00:00:00+00';
const JUNE_FROM = '2025-06-01T00:00:00+00';
const JUNE_TO = '2025-07-01T00:00:00+00';
const stamp = (k, at) => `update challenges set finished_at = '${at}' where id = ${ctx(k)}::uuid;`;
const accept = (k, user) => `${as(user)} update challenge_participants set status = 'accepted', responded_at = now() where challenge_id = ${ctx(k)}::uuid and user_id = '${user}'; reset role;`;

steps.push(
  ['cov: an invited person cannot leave (expect ERR)', `
    ${as(A)} ${create('lv_inv', { kind: 'total', durationDays: 7 }, [B])} reset role;
    ${as(B)} select leave_challenge(${ctx('lv_inv')}::uuid); reset role;
  `],
  ['cov: a non-participant cannot leave (expect ERR)', `
    ${as(C)} select leave_challenge(${ctx('lv_inv')}::uuid); reset role;
  `],
  ['cov: a declined invite cannot leave (expect ERR)', `
    ${as(A)} ${create('lv_dec', { kind: 'best_set' }, [B])} reset role;
    ${as(B)} update challenge_participants set status = 'declined', responded_at = now()
      where challenge_id = ${ctx('lv_dec')}::uuid and user_id = '${B}'; reset role;
    ${as(B)} select leave_challenge(${ctx('lv_dec')}::uuid); reset role;
  `],
  ['cov: only an accepted participant can leave, and only once', `
    ${as(A)} ${create('lv_ok', { kind: 'total', durationDays: 7 }, [B])} reset role;
    ${accept('lv_ok', B)}
    ${as(B)} select leave_challenge(${ctx('lv_ok')}::uuid); reset role;
    select status as left_status from challenge_participants
      where challenge_id = ${ctx('lv_ok')}::uuid and user_id = '${B}';
    ${as(A)} select
      (select x->>'canDoPushUps' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('lv_ok')}) as a_can_do,
      (select x->>'isMyTurn' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('lv_ok')}) as a_turn
    ; reset role;
    ${as(B)} select
      (select count(*) from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('lv_ok')}) as b_open
    ; reset role;
  `],
  ['cov: leaving a second time is rejected (expect ERR)', `
    ${as(B)} select leave_challenge(${ctx('lv_ok')}::uuid); reset role;
  `],
  ['cov: the creator cannot cancel after someone has joined (expect ERR)', `
    ${as(A)} select cancel_challenge(${ctx('lv_ok')}::uuid); reset role;
  `],
  ['cov: records count a win, a tie, a forfeit, a cancel, and an expiry in one period', `
    ${as(A)} ${create('rwin', { kind: 'best_set', deadlineHours: 24 }, [B])} reset role;
    ${accept('rwin', B)}
    ${battleSet('rwin-a', 20, 'rwin', A)}
    ${battleSet('rwin-b', 8, 'rwin', B)}
    select finalize_challenges();
    ${stamp('rwin', '2025-03-15T12:00:00+00')}

    ${as(A)} ${create('rtie', { kind: 'best_set', deadlineHours: 24 }, [B])} reset role;
    ${accept('rtie', B)}
    ${battleSet('rtie-a', 10, 'rtie', A)}
    ${battleSet('rtie-b', 10, 'rtie', B)}
    select finalize_challenges();
    ${stamp('rtie', '2025-03-16T12:00:00+00')}

    ${as(A)} ${create('rfor', { kind: 'total', window: 'custom', customStartsAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(), customEndsAt: new Date(Date.now() + 2 * 3600 * 1000).toISOString() }, [B])} reset role;
    ${accept('rfor', B)}
    ${solo('rfor-a', 12, A)}
    ${solo('rfor-b', 4, B)}
    ${as(B)} select leave_challenge(${ctx('rfor')}::uuid); reset role;
    update sets
       set started_at = now() - interval '40 minutes',
           ended_at = (now() - interval '40 minutes') + (ended_at - started_at),
           received_at = now() - interval '30 minutes'
     where client_set_id in ('rfor-a', 'rfor-b');
    update challenges set ends_at = now() - interval '16 minutes' where id = ${ctx('rfor')}::uuid;
    select finalize_challenges();
    ${stamp('rfor', '2025-03-17T12:00:00+00')}

    ${as(A)} ${create('rcan', { kind: 'best_set' }, [B])} reset role;
    ${as(A)} select cancel_challenge(${ctx('rcan')}::uuid); reset role;
    ${stamp('rcan', '2025-03-18T12:00:00+00')}

    ${as(A)} ${create('rexp', { kind: 'best_set' }, [B])} reset role;
    update challenges set
      status = 'expired',
      created_at = '2025-03-10T12:00:00+00',
      invite_expires_at = '2025-03-10T13:00:00+00',
      ends_at = '2025-03-10T14:00:00+00',
      finished_at = '2025-03-19T12:00:00+00'
     where id = ${ctx('rexp')}::uuid;

    ${as(A)} select
      (my_challenge_record('${MARCH_FROM}', '${MARCH_TO}')->>'wins')::int as a_wins,
      (my_challenge_record('${MARCH_FROM}', '${MARCH_TO}')->>'ties')::int as a_ties,
      (my_challenge_record('${MARCH_FROM}', '${MARCH_TO}')->>'losses')::int as a_losses,
      (my_challenge_record('${MARCH_FROM}', '${MARCH_TO}')->>'forfeits')::int as a_forfeits,
      (my_challenge_record('${MARCH_FROM}', '${MARCH_TO}')->>'cancelled')::int as a_cancelled,
      (my_challenge_record('${MARCH_FROM}', '${MARCH_TO}')->>'expired')::int as a_expired,
      (my_challenge_record('${MARCH_FROM}', '${MARCH_TO}')->>'declined')::int as a_declined,
      (select f from jsonb_array_elements(my_challenge_record('${MARCH_FROM}', '${MARCH_TO}')->'friends') f
        where f->>'userId' = '${B}') as a_friend,
      (select jsonb_agg(e->>'outcome' order by e->>'outcome')
         from jsonb_array_elements(my_challenge_record('${MARCH_FROM}', '${MARCH_TO}')->'otherEvents') e) as a_other,
      (select status from challenges where id = ${ctx('rfor')}::uuid) as forfeit_status,
      (select r.is_winner from challenge_results r
        where r.challenge_id = ${ctx('rfor')}::uuid and r.user_id = '${A}') as a_forfeit_win
    ; reset role;
    ${as(B)} select
      (my_challenge_record('${MARCH_FROM}', '${MARCH_TO}')->>'wins')::int as b_wins,
      (my_challenge_record('${MARCH_FROM}', '${MARCH_TO}')->>'ties')::int as b_ties,
      (my_challenge_record('${MARCH_FROM}', '${MARCH_TO}')->>'losses')::int as b_losses,
      (my_challenge_record('${MARCH_FROM}', '${MARCH_TO}')->>'forfeits')::int as b_forfeits,
      (my_challenge_record('${MARCH_FROM}', '${MARCH_TO}')->>'cancelled')::int as b_cancelled,
      (my_challenge_record('${MARCH_FROM}', '${MARCH_TO}')->>'expired')::int as b_expired,
      (my_challenge_record('${MARCH_FROM}', '${MARCH_TO}')->>'declined')::int as b_declined,
      (select f from jsonb_array_elements(my_challenge_record('${MARCH_FROM}', '${MARCH_TO}')->'friends') f
        where f->>'userId' = '${A}') as b_friend,
      jsonb_array_length(coalesce(my_challenge_record('${MARCH_FROM}', '${MARCH_TO}')->'otherEvents', '[]'::jsonb)) as b_other_n
    ; reset role;
  `],
  ['cov: period bounds are half-open and the default window uses the profile time zone', `
    ${as(A)} ${create('rbefore', { kind: 'best_set' }, [B])} reset role;
    ${as(A)} select cancel_challenge(${ctx('rbefore')}::uuid); reset role;
    ${stamp('rbefore', '2025-05-31T23:59:59+00')}
    ${as(A)} ${create('ron', { kind: 'best_set' }, [B])} reset role;
    ${as(A)} select cancel_challenge(${ctx('ron')}::uuid); reset role;
    ${stamp('ron', '2025-06-01T00:00:00+00')}
    ${as(A)} ${create('rafter', { kind: 'best_set' }, [B])} reset role;
    ${as(A)} select cancel_challenge(${ctx('rafter')}::uuid); reset role;
    ${stamp('rafter', '2025-07-01T00:00:00+00')}
    ${as(A)} select
      (my_challenge_record('${JUNE_FROM}', '${JUNE_TO}')->>'cancelled')::int as june_cancelled,
      (select e->>'challengeId' = ${ctx('ron')}
         from jsonb_array_elements(my_challenge_record('${JUNE_FROM}', '${JUNE_TO}')->'otherEvents') e) as june_is_on,
      (my_challenge_record(null, '2026-07-15T16:00:00+00')->>'periodFrom')::timestamptz = '2026-06-15T04:00:00+00' as ny_from_ok,
      (my_challenge_record(null, '2026-07-15T16:00:00+00')->>'periodTo')::timestamptz = '2026-07-15T16:00:00+00' as ny_to_ok
    ; reset role;
    ${as(C)} select
      (my_challenge_record(null, '2026-07-15T16:00:00+00')->>'periodFrom')::timestamptz = '2026-06-15T00:00:00+00' as utc_from_ok
    ; reset role;
  `],
  ['cov: Your turn lists invites first, then other action, then waiting, by sooner end', `
    ${as(B)} ${create('so_inv', { kind: 'best_set', deadlineHours: 24 }, [A])} reset role;
    ${as(A)} ${create('so_act', { kind: 'total', durationDays: 7 }, [B])} reset role;
    ${accept('so_act', B)}
    ${as(A)} ${create('so_wait', { kind: 'best_set', deadlineHours: 24 }, [B])} reset role;
    ${accept('so_wait', B)}
    ${battleSet('so-wait-a', 6, 'so_wait', A)}
    update challenges set ends_at = now() + interval '10 days' where id = ${ctx('so_act')}::uuid;
    update challenges set ends_at = now() + interval '12 hours' where id = ${ctx('so_wait')}::uuid;
    ${as(A)} select
      (select array_agg(x->>'challengeId' order by ord)
         from jsonb_array_elements(my_open_challenges()) with ordinality as t(x, ord)
        where x->>'challengeId' in (${ctx('so_inv')}, ${ctx('so_act')}, ${ctx('so_wait')}))
        = array[${ctx('so_inv')}, ${ctx('so_act')}, ${ctx('so_wait')}] as order_ok,
      (select x->>'needsResponse' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('so_inv')}) as inv_needs,
      (select x->>'canDoPushUps' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('so_act')}) as act_can,
      (select x->>'isMyTurn' from jsonb_array_elements(my_open_challenges()) x where x->>'challengeId' = ${ctx('so_wait')}) as wait_turn
    ; reset role;
  `],
  ['cov: rematch_defaults is the other participant, a timed best set, and a leftover month', `
    ${as(B)} select
      rematch_defaults('11111111-1111-4111-8111-111111111111'::uuid)->'friendIds' as b_friends
    ; reset role;
    ${as(A)} ${create('rmtimed', { kind: 'best_set', durationS: 60, deadlineHours: 72 }, [B])} reset role;
    ${as(A)} ${create('rmmonth', { kind: 'total', durationDays: 30 }, [B])} reset role;
    reset role;
    update challenges set duration_days = null, window_unit = 'month' where id = ${ctx('rmmonth')}::uuid;
    ${as(A)} select
      rematch_defaults(${ctx('rmtimed')}::uuid)->>'kind' as timed_kind,
      (rematch_defaults(${ctx('rmtimed')}::uuid)->>'durationS')::int as timed_s,
      (rematch_defaults(${ctx('rmtimed')}::uuid)->>'deadlineHours')::int as timed_h,
      rematch_defaults(${ctx('rmtimed')}::uuid)->>'lengthLabel' as timed_label,
      (rematch_defaults(${ctx('rmmonth')}::uuid)->>'durationDays')::int as month_days
    ; reset role;
  `],
  ['cov: only the creator can add an invite link on an open challenge', `
    ${as(A)} ${create('ilink', { kind: 'best_set', deadlineHours: 24 }, [B])} reset role;
    ${as(A)}
      insert into test_ctx(k, v)
      select 'ilink_tok', create_invite_link(${ctx('ilink')}::uuid)
      on conflict (k) do update set v = excluded.v;
    reset role;
    select invite_preview((select v from test_ctx where k = 'ilink_tok'))->>'status' as preview;
  `],
  ['cov: a participant who did not create it cannot add a link (expect ERR)', `
    ${as(B)} select create_invite_link(${ctx('ilink')}::uuid); reset role;
  `],
);

Object.assign(checks, {
  'cov: only an accepted participant can leave, and only once': (r) => {
    const left = r.find((row) => row[0] && 'left_status' in row[0])[0];
    const a = r.find((row) => row[0] && 'a_can_do' in row[0])[0];
    const b = r.find((row) => row[0] && 'b_open' in row[0])[0];
    ok(left.left_status === 'forfeited', 'status ' + JSON.stringify(left));
    ok(a.a_can_do === 'true' && a.a_turn === 'true', 'creator still plays ' + JSON.stringify(a));
    ok(Number(b.b_open) === 0, 'leaver is off the open list ' + JSON.stringify(b));
  },
  'cov: records count a win, a tie, a forfeit, a cancel, and an expiry in one period': (r) => {
    const a = r.find((row) => row[0] && 'a_wins' in row[0])[0];
    const b = r.find((row) => row[0] && 'b_wins' in row[0])[0];
    ok(Number(a.a_wins) === 2 && Number(a.a_ties) === 1 && Number(a.a_losses) === 0 && Number(a.a_forfeits) === 0 && Number(a.a_cancelled) === 1 && Number(a.a_expired) === 1 && Number(a.a_declined) === 0, 'A header ' + JSON.stringify(a));
    ok(a.forfeit_status === 'completed' && a.a_forfeit_win === true, 'forfeit result ' + JSON.stringify({ st: a.forfeit_status, win: a.a_forfeit_win }));
    const af = a.a_friend;
    ok(af && Number(af.wins) === 2 && Number(af.ties) === 1 && Number(af.losses) === 0 && Number(af.forfeits) === 0, 'A friend ' + JSON.stringify(af));
    const other = a.a_other;
    ok(Array.isArray(other) && other.length === 2 && other.includes('cancelled') && other.includes('expired'), 'A other ' + JSON.stringify(other));
    ok(Number(b.b_wins) === 0 && Number(b.b_ties) === 1 && Number(b.b_losses) === 1 && Number(b.b_forfeits) === 1 && Number(b.b_cancelled) === 0 && Number(b.b_expired) === 0 && Number(b.b_declined) === 0 && Number(b.b_other_n) === 0, 'B header ' + JSON.stringify(b));
    const bf = b.b_friend;
    ok(bf && Number(bf.wins) === 0 && Number(bf.ties) === 1 && Number(bf.losses) === 1 && Number(bf.forfeits) === 1, 'B friend ' + JSON.stringify(bf));
  },
  'cov: period bounds are half-open and the default window uses the profile time zone': (r) => {
    const a = r.find((row) => row[0] && 'june_cancelled' in row[0])[0];
    const c = r.find((row) => row[0] && 'utc_from_ok' in row[0])[0];
    ok(Number(a.june_cancelled) === 1 && a.june_is_on === true, 'bounds ' + JSON.stringify(a));
    ok(a.ny_from_ok === true && a.ny_to_ok === true, 'NY period ' + JSON.stringify(a));
    ok(c.utc_from_ok === true, 'UTC period ' + JSON.stringify(c));
  },
  'cov: Your turn lists invites first, then other action, then waiting, by sooner end': (r) => {
    const x = r.find((row) => row[0] && 'order_ok' in row[0])[0];
    ok(x.order_ok === true && x.inv_needs === 'true' && x.act_can === 'true' && x.wait_turn === 'false', 'sort ' + JSON.stringify(x));
  },
  'cov: rematch_defaults is the other participant, a timed best set, and a leftover month': (r) => {
    const b = r.find((row) => row[0] && 'b_friends' in row[0])[0];
    const a = r.find((row) => row[0] && 'timed_kind' in row[0])[0];
    ok(Array.isArray(b.b_friends) && b.b_friends.length === 1 && b.b_friends[0] === A, 'B friends ' + JSON.stringify(b));
    ok(a.timed_kind === 'best_set' && Number(a.timed_s) === 60 && Number(a.timed_h) === 72 && a.timed_label === '3 days' && Number(a.month_days) === 30, 'prefill ' + JSON.stringify(a));
  },
  'cov: only the creator can add an invite link on an open challenge': (r) => {
    const x = r.find((row) => row[0] && 'preview' in row[0])[0];
    ok(x.preview === 'ok', 'preview ' + JSON.stringify(x));
  },
});

// RFC 0002: reps counted through a tracking gap (depth_inferred), the face sample rate, and the
// detector v3 scale (shared 0.178 m anchor bottom, Full 0.90 / Good 0.70 / count 0.40).
const cfg3 = { ...cfg, algorithmVersion: 3, floorDistance: 0.178, fullRatio: 0.9, goodRatio: 0.7, minCountRatio: 0.4, topZoneRatio: 0.25 };
function gapSet(id) {
  // Top 0.42 m. Rep 1: tracked to 0.19 m (ratio 0.95). Reps 2-4 bottom out at 0.36 m (ratio 0.25,
  // under the count line): 2 is inferred with a gap in the trace, 3 is inferred with no gap in the
  // trace, 4 is not inferred.
  const r = rec(id, 4, 1500, [0.19, 0.36, 0.36, 0.36], { extra: { detectorConfig: cfg3, faceSampleHz: 28.5 } });
  r.reps[1].depthInferred = true;
  r.reps[2].depthInferred = true;
  const from = r.reps[1].startedAt - r.startedAt, to = r.reps[1].timestamp - r.startedAt;
  r.trace = r.trace.map(([ms, d]) => [ms, ms > from + 200 && ms < to - 200 ? null : d]);
  return r;
}
steps.push(
  ['rfc0002: v3 set stores inferred reps and sample rate; inferred reps are Good only with a gap in the trace', `${as(A)} select submit_set(${q(gapSet('rfc2-gap'))}) is not null; reset role;
    select rm.rep_index, rm.quality, rm.implausible_reason, rm.depth_inferred from rep_metrics rm join sets s on s.id = rm.set_id where s.client_set_id = 'rfc2-gap' order by rm.rep_index;
    select sm.inferred_reps, sm.good_or_better_reps, s.face_sample_hz, c.algorithm_version, c.floor_distance_m::float8 floor_m from set_metrics sm join sets s on s.id = sm.set_id join detector_configs c on c.id = s.detector_config_id where s.client_set_id = 'rfc2-gap';`],
  ['rfc0002: an older app (v2, no new fields) stores false and null and keeps the v2 grades', `${as(A)} select submit_set(${q(rec('rfc2-old', 2, 1500, [0.19, 0.36]))}) is not null; reset role;
    select rm.rep_index, rm.quality, rm.implausible_reason, rm.depth_inferred, s.face_sample_hz from rep_metrics rm join sets s on s.id = rm.set_id where s.client_set_id = 'rfc2-old' order by rm.rep_index;`],
  ['rfc0002: submit_set refuses a face sample rate out of range (expect ERR)', `${as(A)} select submit_set(${q(rec('rfc2-hz', 1, 1500, [0.19], { extra: { detectorConfig: cfg3, faceSampleHz: 500 } }))}); reset role;`],
);
Object.assign(checks, {
  'rfc0002: v3 set stores inferred reps and sample rate; inferred reps are Good only with a gap in the trace': (r) => {
    const reps = r[1].map((x) => [x.rep_index, x.quality, x.implausible_reason, x.depth_inferred]);
    ok(JSON.stringify(reps) === JSON.stringify([
      [1, 'full', null, false],
      [2, 'good', null, true],
      [3, 'good', 'inferred_without_gap', true],
      [4, 'shallow', 'below_count_threshold', false],
    ]), 'reps ' + JSON.stringify(reps));
    const s = r[2][0];
    ok(Number(s.inferred_reps) === 2 && Number(s.good_or_better_reps) === 2, 'set ' + JSON.stringify(s));
    ok(Math.abs(s.face_sample_hz - 28.5) < 1e-6 && s.algorithm_version === 3 && Math.abs(s.floor_m - 0.178) < 1e-9, 'config ' + JSON.stringify(s));
  },
  'rfc0002: an older app (v2, no new fields) stores false and null and keeps the v2 grades': (r) => {
    const reps = r[1].map((x) => [x.rep_index, x.quality, x.implausible_reason, x.depth_inferred, x.face_sample_hz]);
    // v2 scale (0.08 m floor, Full 0.70 / Good 0.45 / count 0.30): 0.19 m is Good (0.68), 0.36 m is below the count line.
    ok(JSON.stringify(reps) === JSON.stringify([
      [1, 'good', null, false, null],
      [2, 'shallow', 'below_count_threshold', false, null],
    ]), 'reps ' + JSON.stringify(reps));
  },
});

// RFC 0002 phase 2 (#99): one counted-rep rule. The shared fixtures run here through submit_set and
// rep_metrics, and in Jest through src/core/counting.ts (__tests__/countingParity.test.ts), against
// the same expected values. The app's bundled counting settings must equal the newest config row.
const counting = JSON.parse(fs.readFileSync(new URL('./fixtures/counting.json', import.meta.url), 'utf8'));
const poseCounting = JSON.parse(fs.readFileSync(new URL('./fixtures/pose-counting.json', import.meta.url), 'utf8'));
counting.cases = [...counting.cases, ...poseCounting.cases];
const bundled = JSON.parse(fs.readFileSync(new URL('../../src/core/detectorConfig.json', import.meta.url), 'utf8'));
const parityStart = Date.now() - 120000;
function parityPayload(c, i) {
  const shift = parityStart - c.set.startedAt;
  const t = (v) => (v == null ? v : v + shift);
  const p = {
    ...c.set,
    id: `parity-${i}`,
    startedAt: t(c.set.startedAt),
    endedAt: t(c.set.endedAt),
    depthTracking: true,
    timeZone: 'America/New_York',
    reps: c.set.reps.map((r) => ({ ...r, timestamp: t(r.timestamp), startedAt: t(r.startedAt), bottomAt: t(r.bottomAt) })),
  };
  if (c.set.version >= 2) {
    p.detectorConfig = c.set.tracker === 'upper_body_pose'
      ? bundled
      : { algorithmVersion: 4, floorDistance: 0.178, fullRatio: 0.9, goodRatio: 0.7, minCountRatio: 0.4, topZoneRatio: 0.25, minRepIntervalMs: 400, smoothingWindow: 3 };
  }
  if (!p.trace.length) delete p.trace;
  return p;
}
counting.cases.forEach((c, i) => {
  const title = `counting parity: ${c.name}`;
  const challengeId = `5e7c0000-0000-4000-8000-${String(i).padStart(12, '0')}`;
  const submit = c.challenge
    ? `insert into challenges(id,created_by,mode,kind,metric,duration_s,invite_expires_at,ends_at) values ('${challengeId}','${A}','async','best_set','rep_count',${c.durationS ?? 'null'},now()+interval '1 day',now()+interval '1 day');
       select set_config('request.jwt.claim.sub','',false); set role service_role;
       select public.submit_set(${q({ ...parityPayload(c, i), challengeId, userId: A })}) is not null; reset role;`
    : `${as(A)} select submit_set(${q(parityPayload(c, i))}) is not null; reset role;`;
  steps.push([title, `${submit}
    select rm.rep_index, rm.quality, rm.implausible_reason, coalesce(rm.quality >= 'good' and rm.implausible_reason is null, false) as counts
      from rep_metrics rm join sets s on s.id = rm.set_id where s.client_set_id = 'parity-${i}' order by rm.rep_index;
    select private.counted_reps(s.id) as counted, sm.good_or_better_reps,
           (select valid_reps from challenge_entries e where e.entry_set_id = s.id) as challenge_reps
      from sets s join set_metrics sm on sm.set_id = s.id where s.client_set_id = 'parity-${i}';`]);
  checks[title] = (r) => {
    const reps = r[r.length - 2].map((x) => ({ index: x.rep_index, quality: x.quality, reason: x.implausible_reason, counts: x.counts }));
    ok(JSON.stringify(reps) === JSON.stringify(c.expected), `${c.name}: reps ${JSON.stringify(reps)}`);
    const total = r[r.length - 1][0];
    const counted = c.expected.filter((v) => v.counts).length;
    ok(total.counted === counted && Number(total.good_or_better_reps) === counted, `${c.name}: counted ${JSON.stringify(total)}`);
    if (c.challenge) ok(Number(total.challenge_reps) === c.challengeCounted, `${c.name}: challenge ${JSON.stringify(total)}`);
  };
});
steps.push(
  ['counting parity: the app bundles the newest detector_configs row', `select algorithm_version, floor_distance_m::float8 as floor, full_ratio::float8 as full, good_ratio::float8 as good, min_count_ratio::float8 as min_count, top_zone_ratio::float8 as top_zone, min_rep_interval_ms, smoothing_window, min_elbow_flex_deg::float8 as min_elbow, head_bob_drop::float8 as head_bob, joint_confidence::float8 as joint_confidence from detector_configs order by algorithm_version desc, id limit 1;`],
  ['rfc0002 phase 2: a 1.3.x upload with the proximity fields still saves and maps to its own config row', `${as(A)} select submit_set(${q({ ...rec('rfc2-13x', 3, 1500, [0.15]), proximityAvailable: true })}) is not null; reset role;
    select c.algorithm_version, (select count(*) from detector_configs d where d.algorithm_version = 2) as v2_rows, (select count(*) from reps r where r.set_id = s.id) as reps
      from sets s join detector_configs c on c.id = s.detector_config_id where s.client_set_id = 'rfc2-13x';`],
  ['rfc0002 phase 2: the proximity columns and type are gone', `select table_name, column_name from information_schema.columns where table_schema = 'public' and (column_name like '%proximity%' or column_name = 'min_near_duration_ms' or (table_name = 'reps' and column_name = 'source')) order by 1, 2;
    select count(*) as types from pg_type where typname = 'rep_source';`],
  ['rfc0002 phase 2: the recreated views keep their grants', `select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) as privileges from information_schema.role_table_grants
      where table_schema = 'public' and table_name in ('rep_metrics', 'set_metrics', 'challenge_entries', 'daily_totals', 'weekly_totals', 'monthly_totals')
        and grantee in ('anon', 'authenticated', 'service_role') group by 1, 2 order by 1, 2;`],
);
Object.assign(checks, {
  'counting parity: the app bundles the newest detector_configs row': (r) => {
    const row = r[0][0];
    const want = {
      algorithm_version: bundled.algorithmVersion, floor: bundled.floorDistance, full: bundled.fullRatio, good: bundled.goodRatio,
      min_count: bundled.minCountRatio, top_zone: bundled.topZoneRatio, min_rep_interval_ms: bundled.minRepIntervalMs, smoothing_window: bundled.smoothingWindow,
      min_elbow: bundled.minElbowFlexDeg ?? null, head_bob: bundled.headBobDrop ?? null, joint_confidence: bundled.jointConfidence,
    };
    ok(JSON.stringify(row) === JSON.stringify(want), `src/core/detectorConfig.json ${JSON.stringify(want)} differs from the newest detector_configs row ${JSON.stringify(row)}. Change both together.`);
  },
  'rfc0002 phase 2: a 1.3.x upload with the proximity fields still saves and maps to its own config row': (r) => {
    const x = r[1][0];
    ok(x.algorithm_version === 2 && Number(x.v2_rows) === 1 && Number(x.reps) === 3, JSON.stringify(x));
  },
  'rfc0002 phase 2: the proximity columns and type are gone': (r) => {
    ok(r[0].length === 0, 'columns ' + JSON.stringify(r[0]));
    ok(Number(r[1][0].types) === 0, 'rep_source still exists');
  },
  'rfc0002 phase 2: the recreated views keep their grants': (r) => {
    const all = 'DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE';
    const got = Object.fromEntries(r[0].map((x) => [`${x.table_name} ${x.grantee}`, x.privileges]));
    const want = {
      'challenge_entries anon': all, 'challenge_entries authenticated': all, 'challenge_entries service_role': all,
      'daily_totals authenticated': 'SELECT', 'daily_totals service_role': all,
      'monthly_totals authenticated': 'SELECT', 'monthly_totals service_role': all,
      'rep_metrics authenticated': all, 'rep_metrics service_role': all,
      'set_metrics authenticated': all, 'set_metrics service_role': all,
      'weekly_totals authenticated': 'SELECT', 'weekly_totals service_role': all,
    };
    ok(JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got));
  },
});


// RFC 0003: signed-in uploads use a published detector config; leftover private
// execute grants are revoked; internal tables stay unreadable to the app roles.
const publishedV4 = {
  algorithmVersion: 4, floorDistance: 0.178, fullRatio: 0.9, goodRatio: 0.7,
  minCountRatio: 0.4, topZoneRatio: 0.25, minRepIntervalMs: 400, smoothingWindow: 3,
};
const unpublishedCfg = { ...publishedV4, floorDistance: 0.05 };
steps.push(
  ['rfc0003: ensure_detector_config without a session is rejected (expect ERR)',
   `set role authenticated; select set_config('request.jwt.claim.sub','',false); select ensure_detector_config(${q(publishedV4)}); reset role;`],
  ['rfc0003: a published config returns its id',
   `${as(A)} select ensure_detector_config(${q(publishedV4)}) = (select id from detector_configs where algorithm_version = 4) as ok; reset role;`],
  ['rfc0003: a made-up config is rejected and does not insert a row (expect ERR)',
   `${as(A)} select ensure_detector_config(${q(unpublishedCfg)}); reset role;`],
  ['rfc0003: no unpublished detector_configs row was inserted',
   `select count(*)::int as n from detector_configs where floor_distance_m = 0.05;`],
  ['rfc0003: service_role can still look up a published config',
   `set role service_role; select ensure_detector_config(${q(publishedV4)}) is not null as ok; reset role;`],
  ['rfc0003: signed-in submit_set still queues a notification for a published config',
   `${as(A)} select submit_set(${q(rec('rfc3-pub', 2, 1500, [0.15], { extra: { detectorConfig: publishedV4 } }))}) is not null; reset role;`],
  ['rfc0003: anon cannot execute leftover private helpers (expect ERR)',
   `set role anon; select private.person_label('x','Y'); reset role;`],
  ['rfc0003: authenticated cannot execute private helpers that invoker callers do not need (expect ERR)',
   `${as(A)} select private.notification_is_quiet('daily_nudge'); reset role;`],
  ['rfc0003: authenticated cannot read friend_invite_links (expect ERR)',
   `${as(A)} select count(*) from public.friend_invite_links; reset role;`],
  ['rfc0003: authenticated cannot read friend_invite_redemptions (expect ERR)',
   `${as(A)} select count(*) from private.friend_invite_redemptions; reset role;`],
  ['rfc0003: authenticated cannot read server_config (expect ERR)',
   `${as(A)} select count(*) from private.server_config; reset role;`],
);
Object.assign(checks, {
  'rfc0003: a published config returns its id': (r) => ok(r[0][0].ok === true, JSON.stringify(r[0])),
  'rfc0003: no unpublished detector_configs row was inserted': (r) => ok(r[0][0].n === 0, JSON.stringify(r[0])),
  'rfc0003: service_role can still look up a published config': (r) => ok(r[0][0].ok === true, JSON.stringify(r[0])),
  'rfc0003: signed-in submit_set still queues a notification for a published config': (r) => ok(r[0][0] && Object.values(r[0][0])[0] === true, JSON.stringify(r[0])),
});

steps.push(
  ['rfc0007: idle settings are published and the old max-reps idle key is gone',
   `select key, value::text as value from app_settings where key in ('set_idle_warn_after_s', 'set_idle_countdown_s') order by key;
    select value ? 'max_reps_idle_end_s' as has_old, value ? 'max_reps_cap_s' as has_cap,
           description not like '%idle_end_s%' as desc_ok
      from app_settings where key = 'async_battle_defaults';
    set role anon;
    select key, value::text as value from app_settings where key in ('set_idle_warn_after_s', 'set_idle_countdown_s') order by key;
    reset role;`],
);
Object.assign(checks, {
  'rfc0007: idle settings are published and the old max-reps idle key is gone': (r) => {
    ok(r[0].length === 2 && r[0][0].key === 'set_idle_countdown_s' && r[0][0].value === '5'
      && r[0][1].key === 'set_idle_warn_after_s' && r[0][1].value === '3', 'keys ' + JSON.stringify(r[0]));
    ok(r[1][0].has_old === false && r[1][0].has_cap === true && r[1][0].desc_ok === true, 'defaults ' + JSON.stringify(r[1]));
    ok(r[2].length === 2 && r[2][0].value === '5' && r[2][1].value === '3', 'anon ' + JSON.stringify(r[2]));
  },
});

steps.push(
  ['rfc0008: invite_accept_days is published at 3',
   `select (value->>'invite_accept_days')::int as days from app_settings where key = 'async_battle_defaults';`],
  ['rfc0008: setup friends and names',
   `${as(A)} update profiles set display_name = 'Sunny' where id = '${A}'; select send_friend_request('carol'); reset role;
    ${as(C)} update profiles set display_name = 'Carol' where id = '${C}'; select respond_friend_request('${A}', true); reset role;
    ${as(B)} update profiles set display_name = 'Bob' where id = '${B}'; reset role;`],
  ['rfc0008: a 30-day window expires the invite in 3 days, a 1-day window ends with the challenge',
   `${as(A)} ${create('r8_30', { kind: 'total', durationDays: 30, inviteLink: true }, [B])}
            ${create('r8_1', { kind: 'total', durationDays: 1, inviteLink: true }, [B])}
            ${create('r8_later', { kind: 'total', durationDays: 30 }, [B])}
    select create_invite_link(${ctx('r8_later')}::uuid);
    reset role;
    select
      (select invite_expires_at > now() + interval '2 days 23 hours' and invite_expires_at < now() + interval '3 days 1 hour'
         and invite_expires_at < ends_at from challenges where id = ${ctx('r8_30')}::uuid) as long_invite_3_days,
      (select invite_expires_at = ends_at from challenges where id = ${ctx('r8_1')}::uuid) as day_invite_at_end,
      (select l.expires_at = c.invite_expires_at
         from challenge_invite_links l join challenges c on c.id = l.challenge_id
        where c.id = ${ctx('r8_30')}::uuid and l.revoked_at is null) as long_link_matches,
      (select l.expires_at = c.invite_expires_at
         from challenge_invite_links l join challenges c on c.id = l.challenge_id
        where c.id = ${ctx('r8_1')}::uuid and l.revoked_at is null) as day_link_matches,
      (select l.expires_at = c.invite_expires_at
         from challenge_invite_links l join challenges c on c.id = l.challenge_id
        where c.id = ${ctx('r8_later')}::uuid and l.revoked_at is null) as later_link_matches;`],
  ['rfc0008: an already-pending row is not rewritten and stays visible to the owner',
   `${as(A)} ${create('r8_old', { kind: 'total', durationDays: 30 }, [B])} reset role;
    update challenges set invite_expires_at = ends_at where id = ${ctx('r8_old')}::uuid;
    ${solo('r8-old-reps', 8, A)}
    ${as(A)} select
      (select invite_expires_at > now() + interval '26 days' from challenges where id = ${ctx('r8_old')}::uuid) as kept_late_expiry,
      (x->>'pendingAcceptance')::boolean as pending_acceptance,
      x->>'statusKey' as status_key,
      x->>'statusLabel' as status_label,
      (x->>'isMyTurn')::boolean as my_turn,
      (x->>'needsAction')::boolean as needs_action,
      (x->>'canDoPushUps')::boolean as can_do,
      x->>'ctaType' as cta_type,
      x->>'ctaLabel' as cta_label,
      (x->>'sortRank')::int as sort_rank,
      (x->'opponents'->0->>'userId') = '${B}' as opponent_is_b,
      abs((x->>'timeLeftS')::int - floor(extract(epoch from ((x->>'inviteExpiresAt')::timestamptz - now())))) < 2 as time_left_to_invite
    from jsonb_array_elements(my_open_challenges()) x
    where x->>'challengeId' = ${ctx('r8_old')};
    reset role;`],
  ['rfc0008: accepting clears the pending state',
   `${as(B)} update challenge_participants set status='accepted', responded_at=now() where challenge_id=${ctx('r8_old')}::uuid and user_id='${B}'; reset role;
    ${as(A)} select
      (x->>'pendingAcceptance')::boolean as pending_acceptance,
      x->>'statusKey' as status_key,
      (x->>'isMyTurn')::boolean as my_turn
    from jsonb_array_elements(my_open_challenges()) x
    where x->>'challengeId' = ${ctx('r8_old')};
    reset role;`],
  ['rfc0008: open list order is invite, action, pending-not-accepted, then waiting-on',
   `${as(B)} ${create('r8_inv', { kind: 'best_set', deadlineHours: 24 }, [A])} reset role;
    ${as(A)} ${create('r8_act', { kind: 'total', durationDays: 7 }, [B])} reset role;
    ${as(B)} update challenge_participants set status='accepted', responded_at=now() where challenge_id=${ctx('r8_act')}::uuid and user_id='${B}'; reset role;
    ${as(A)} ${create('r8_pend', { kind: 'total', durationDays: 30 }, [B])} reset role;
    ${as(A)} ${create('r8_wait', { kind: 'best_set', deadlineHours: 24 }, [B])} reset role;
    ${as(B)} update challenge_participants set status='accepted', responded_at=now() where challenge_id=${ctx('r8_wait')}::uuid and user_id='${B}'; reset role;
    ${link('r8-wait-a', 6, 'r8_wait', A)}
    ${as(A)}
    with ranked as (
      select x->>'challengeId' as id, (x->>'sortRank')::int as sort_rank, ordinality as ord
        from jsonb_array_elements(my_open_challenges()) with ordinality as t(x, ordinality)
       where x->>'challengeId' in (${ctx('r8_inv')}, ${ctx('r8_act')}, ${ctx('r8_pend')}, ${ctx('r8_wait')})
    )
    select
      (select sort_rank from ranked where id = ${ctx('r8_inv')}) as inv_rank,
      (select sort_rank from ranked where id = ${ctx('r8_act')}) as act_rank,
      (select sort_rank from ranked where id = ${ctx('r8_pend')}) as pend_rank,
      (select sort_rank from ranked where id = ${ctx('r8_wait')}) as wait_rank,
      (select ord from ranked where id = ${ctx('r8_inv')}) < (select ord from ranked where id = ${ctx('r8_act')}) as inv_before_act,
      (select ord from ranked where id = ${ctx('r8_act')}) < (select ord from ranked where id = ${ctx('r8_pend')}) as act_before_pend,
      (select ord from ranked where id = ${ctx('r8_pend')}) < (select ord from ranked where id = ${ctx('r8_wait')}) as pend_before_wait;
    reset role;`],
  ['rfc0008: opponents on a group exclude you and declined people, and stay stably ordered',
   `${as(A)} ${create('r8_grp', { kind: 'total', durationDays: 7 }, [B, C])} reset role;
    ${as(A)}
    select
      jsonb_array_length(x->'opponents') as n,
      x->'opponents'->0->>'displayName' as first_name,
      x->'opponents'->1->>'displayName' as second_name,
      (select bool_and(o->>'userId' is distinct from '${A}') from jsonb_array_elements(x->'opponents') o) as excludes_me,
      x->'opponents' as first_call
    from jsonb_array_elements(my_open_challenges()) x
    where x->>'challengeId' = ${ctx('r8_grp')};
    select x->'opponents' as second_call
    from jsonb_array_elements(my_open_challenges()) x
    where x->>'challengeId' = ${ctx('r8_grp')};
    reset role;`],
  ['rfc0008: a 1-on-1 best-set title is Best set, not Best set vs the opponent',
   `${as(A)} ${create('r8_bstitle', { kind: 'best_set', deadlineHours: 24 }, [B])} reset role;
    ${as(A)} select
      x->>'title' as title,
      x->'opponents'->0->>'displayName' as opponent_name,
      (x->>'title') like 'Best set vs%' as titled_vs
    from jsonb_array_elements(my_open_challenges()) x
    where x->>'challengeId' = ${ctx('r8_bstitle')};
    reset role;`],
  ['rfc0008: pending Most reps is actionable; pending Best set after you have gone is waiting',
   `${as(A)} ${create('r8_tot_act', { kind: 'total', durationDays: 14 }, [B])}
            ${create('r8_best_wait', { kind: 'best_set', deadlineHours: 24 }, [B])}
            ${create('r8_best_play', { kind: 'best_set', deadlineHours: 24 }, [B])}
    reset role;
    ${battleSet('r8-best-wait-a', 8, 'r8_best_wait', A)}
    ${as(B)} ${create('r8_inv_need', { kind: 'total', durationDays: 7 }, [A])} reset role;
    ${as(A)}
    with rows as (
      select
        x->>'challengeId' as id,
        (x->>'isMyTurn')::boolean as my_turn,
        (x->>'needsAction')::boolean as needs_action,
        (x->>'canDoPushUps')::boolean as can_do,
        (x->>'needsResponse')::boolean as needs_response,
        x->>'statusKey' as status_key,
        x->>'ctaType' as cta_type,
        (x->>'pendingAcceptance')::boolean as pending_acceptance,
        (x->>'sortRank')::int as sort_rank
      from jsonb_array_elements(my_open_challenges()) x
      where x->>'challengeId' in (${ctx('r8_tot_act')}, ${ctx('r8_best_wait')}, ${ctx('r8_best_play')}, ${ctx('r8_inv_need')})
    )
    select
      (select row_to_json(r) from rows r where r.id = ${ctx('r8_tot_act')}) as most_reps,
      (select row_to_json(r) from rows r where r.id = ${ctx('r8_best_wait')}) as best_after,
      (select row_to_json(r) from rows r where r.id = ${ctx('r8_best_play')}) as best_to_play,
      (select row_to_json(r) from rows r where r.id = ${ctx('r8_inv_need')}) as invite;
    reset role;`],
  ['rfc0008: a pending challenge is absent from records',
   `${as(A)} select
      (select count(*) from jsonb_array_elements(coalesce(my_challenge_record()->'friends', '[]'::jsonb)) f
        where f->>'lastOutcome' is not null and exists (
          select 1 from jsonb_array_elements(my_open_challenges()) x
           where x->>'challengeId' = ${ctx('r8_pend')} and (x->>'pendingAcceptance')::boolean
        ) and false) as never,
      (select count(*) from private.challenge_record_events e where e.challenge_id = ${ctx('r8_pend')}::uuid) as events;
    reset role;`],
  ['rfc0008: never-accepted 1-on-1 expires with no results and counts as Expired',
   `${as(A)} ${create('r8_exp', { kind: 'total', durationDays: 7 }, [B])} reset role;
    update challenges
       set created_at = now() - interval '4 days',
           starts_at = now() - interval '4 days',
           ends_at = now() - interval '1 hour',
           invite_expires_at = now() - interval '1 hour'
     where id = ${ctx('r8_exp')}::uuid;
    select set_config('request.jwt.claim.sub','',false);
    select finalize_challenges() as finalized;
    ${as(A)} select
      (select status from challenges where id = ${ctx('r8_exp')}::uuid) as challenge_status,
      (select status from challenge_participants where challenge_id = ${ctx('r8_exp')}::uuid and user_id = '${B}') as invitee_status,
      (select count(*)::int from challenge_results where challenge_id = ${ctx('r8_exp')}::uuid) as results,
      (my_challenge_record(now() - interval '1 day', now() + interval '1 day')->>'expired')::int > 0 as has_expired,
      (select count(*) from private.challenge_record_events e
        where e.challenge_id = ${ctx('r8_exp')}::uuid and e.user_id = '${A}' and e.outcome = 'expired') as a_expired,
      (select count(*) from private.challenge_record_events e
        where e.challenge_id = ${ctx('r8_exp')}::uuid and e.user_id = '${B}' and e.outcome in ('win', 'loss', 'tie', 'forfeit')) as b_record,
      my_challenges(${ctx('r8_exp')}::uuid)->0->>'resultSubtitle' as subtitle;
    reset role;`],
  ['rfc0008: a group finishes for people who accepted; the unanswered invite is not a win or a loss',
   `${as(A)} ${create('r8_gfin', { kind: 'total', durationDays: 7 }, [B, C])} reset role;
    ${as(B)} update challenge_participants set status='accepted', responded_at=now() where challenge_id=${ctx('r8_gfin')}::uuid and user_id='${B}'; reset role;
    update challenges
       set created_at = now() - interval '7 days',
           starts_at = now() - interval '7 days',
           ends_at = now() + interval '1 hour',
           invite_expires_at = now() + interval '1 hour'
     where id = ${ctx('r8_gfin')}::uuid;
    ${solo('r8-gfin-a', 10, A)}
    ${solo('r8-gfin-b', 6, B)}
    ${placeSet('r8-gfin-a', 'r8_gfin', "interval '1 second'")}
    ${placeSet('r8-gfin-b', 'r8_gfin', "interval '1 second'")}
    update challenges
       set ends_at = now() - interval '1 hour',
           invite_expires_at = now() - interval '1 hour'
     where id = ${ctx('r8_gfin')}::uuid;
    select set_config('request.jwt.claim.sub','',false);
    select finalize_challenges() as finalized;
    ${as(C)} select
      (select status from challenges where id = ${ctx('r8_gfin')}::uuid) as challenge_status,
      (select count(*)::int from challenge_results where challenge_id = ${ctx('r8_gfin')}::uuid) as result_rows,
      (select count(*)::int from challenge_results r where r.challenge_id = ${ctx('r8_gfin')}::uuid and r.user_id in ('${A}', '${B}')) as accepted_rows,
      (select count(*)::int from challenge_results r where r.challenge_id = ${ctx('r8_gfin')}::uuid and r.user_id = '${C}') as carol_results,
      (select status from challenge_participants where challenge_id = ${ctx('r8_gfin')}::uuid and user_id = '${C}') as carol_status,
      (select count(*)::int from private.challenge_record_events e
        where e.challenge_id = ${ctx('r8_gfin')}::uuid and e.user_id = '${C}' and e.outcome in ('win', 'loss', 'tie', 'forfeit')) as carol_record;
    reset role;`],
  ['rfc0008: cancel stays pending-only; no midpoint or still-waiting reminder is queued',
   `${as(A)} ${create('r8_can', { kind: 'best_set', deadlineHours: 24 }, [B])} reset role;
    ${as(A)} select cancel_challenge(${ctx('r8_can')}::uuid); reset role;
    select status from challenges where id = ${ctx('r8_can')}::uuid;
    ${as(A)} ${create('r8_actcan', { kind: 'total', durationDays: 7 }, [B])} reset role;
    ${as(B)} update challenge_participants set status='accepted', responded_at=now() where challenge_id=${ctx('r8_actcan')}::uuid and user_id='${B}'; reset role;
    select
      (select count(*)::int from private.notification_outbox
        where challenge_id in (${ctx('r8_30')}::uuid, ${ctx('r8_pend')}::uuid, ${ctx('r8_can')}::uuid, ${ctx('r8_exp')}::uuid)
          and kind in ('invite_midpoint', 'still_waiting', 'invite_reminder')) as new_kinds,
      (select count(*)::int from private.notification_outbox
        where challenge_id = ${ctx('r8_can')}::uuid and kind = 'challenge_invite' and user_id = '${B}') as invite_push,
      (select count(*)::int from private.notification_outbox
        where challenge_id = ${ctx('r8_exp')}::uuid and kind = 'challenge_expired') as ended_push;`],
  ['rfc0008: cancel after it is active is rejected (expect ERR)',
   `${as(A)} select cancel_challenge(${ctx('r8_actcan')}::uuid); reset role;`],
);
Object.assign(checks, {
  'rfc0008: invite_accept_days is published at 3': (r) => ok(Number(r[0][0].days) === 3, JSON.stringify(r[0])),
  'rfc0008: a 30-day window expires the invite in 3 days, a 1-day window ends with the challenge': (r) => {
    const x = r[r.length - 1][0];
    ok(x.long_invite_3_days === true && x.day_invite_at_end === true && x.long_link_matches === true && x.day_link_matches === true && x.later_link_matches === true, JSON.stringify(x));
  },
  'rfc0008: an already-pending row is not rewritten and stays visible to the owner': (r) => {
    const x = r[r.length - 1][0];
    ok(x.kept_late_expiry === true && x.pending_acceptance === true && x.status_key === 'waiting_to_accept'
      && x.status_label == null && x.my_turn === true && x.needs_action === true && x.can_do === true
      && x.cta_type === 'start_set' && x.cta_label === 'Start a set' && Number(x.sort_rank) === 1
      && x.opponent_is_b === true && x.time_left_to_invite === true, 'open ' + JSON.stringify(x));
  },
  'rfc0008: accepting clears the pending state': (r) => {
    const x = r[r.length - 1][0];
    ok(x && x.pending_acceptance === false && x.status_key !== 'waiting_to_accept' && x.my_turn === true, JSON.stringify(x));
  },
  'rfc0008: open list order is invite, action, pending-not-accepted, then waiting-on': (r) => {
    const x = r[r.length - 1][0];
    ok(Number(x.inv_rank) === 0 && Number(x.act_rank) === 1 && Number(x.pend_rank) === 1 && Number(x.wait_rank) === 3
      && x.inv_before_act === true && x.pend_before_wait === true, JSON.stringify(x));
  },
  'rfc0008: opponents on a group exclude you and declined people, and stay stably ordered': (r) => {
    const a = r[0][0];
    const b = r[1][0];
    ok(Number(a.n) === 2 && a.excludes_me === true && a.first_name === 'Bob' && a.second_name === 'Carol'
      && JSON.stringify(a.first_call) === JSON.stringify(b.second_call), JSON.stringify(r));
  },
  'rfc0008: a 1-on-1 best-set title is Best set, not Best set vs the opponent': (r) => {
    const x = r[r.length - 1][0];
    ok(x.title === 'Best set' && x.opponent_name === 'Bob' && x.titled_vs === false, JSON.stringify(x));
  },
  'rfc0008: pending Most reps is actionable; pending Best set after you have gone is waiting': (r) => {
    const x = r[r.length - 1][0];
    const most = x.most_reps;
    const after = x.best_after;
    const play = x.best_to_play;
    const invite = x.invite;
    ok(most && most.my_turn === true && most.needs_action === true && most.can_do === true
      && most.status_key === 'waiting_to_accept' && most.cta_type === 'start_set'
      && most.pending_acceptance === true && Number(most.sort_rank) === 1, 'most reps ' + JSON.stringify(most));
    ok(after && after.my_turn === false && after.needs_action === false && after.can_do === false
      && after.status_key === 'waiting_to_accept' && after.cta_type === 'none'
      && after.pending_acceptance === true && Number(after.sort_rank) === 2, 'best after ' + JSON.stringify(after));
    ok(play && play.my_turn === true && play.needs_action === true && play.can_do === true
      && play.status_key === 'waiting_to_accept' && play.cta_type === 'play'
      && play.pending_acceptance === true && Number(play.sort_rank) === 1, 'best to play ' + JSON.stringify(play));
    ok(invite && invite.my_turn === true && invite.needs_action === true && invite.needs_response === true
      && invite.status_key === 'invited_you' && invite.cta_type === 'accept_decline'
      && Number(invite.sort_rank) === 0, 'invite ' + JSON.stringify(invite));
  },
  'rfc0008: a pending challenge is absent from records': (r) => {
    ok(Number(r[0][0].events) === 0, JSON.stringify(r[0]));
  },
  'rfc0008: never-accepted 1-on-1 expires with no results and counts as Expired': (r) => {
    const x = r[r.length - 1][0];
    ok(x.challenge_status === 'expired' && x.invitee_status === 'expired' && Number(x.results) === 0
      && x.has_expired === true && Number(x.a_expired) === 1 && Number(x.b_record) === 0
      && typeof x.subtitle === 'string' && /didn't accept/i.test(x.subtitle), JSON.stringify(x));
  },
  'rfc0008: a group finishes for people who accepted; the unanswered invite is not a win or a loss': (r) => {
    const x = r[r.length - 1][0];
    ok(x.challenge_status === 'completed' && Number(x.result_rows) === 2 && Number(x.accepted_rows) === 2
      && Number(x.carol_results) === 0 && x.carol_status === 'expired' && Number(x.carol_record) === 0, JSON.stringify(x));
  },
  'rfc0008: cancel stays pending-only; no midpoint or still-waiting reminder is queued': (r) => {
    const cancelled = r.find((rows) => rows[0] && Object.prototype.hasOwnProperty.call(rows[0], 'status'))?.[0];
    const notifs = r[r.length - 1][0];
    ok(cancelled && cancelled.status === 'cancelled', 'cancel ' + JSON.stringify(r));
    ok(Number(notifs.new_kinds) === 0 && Number(notifs.invite_push) >= 1, 'notifs ' + JSON.stringify(notifs));
  },
});

// #107: Sign in with Apple token storage and revocation on account delete.
const AT1 = 'd7d7d7d7-d7d7-4d7d-8d7d-d7d7d7d7d7d7', AT2 = 'd8d8d8d8-d8d8-4d8d-8d8d-d8d8d8d8d8d8', AT3 = 'd9d9d9d9-d9d9-4d9d-8d9d-d9d9d9d9d9d9';
const asService = `select set_config('request.jwt.claim.sub','',false); set role service_role;`;
steps.push(
  ['apple: setup users', `insert into auth.users values ('${AT1}'),('${AT2}'),('${AT3}');`],
  ['apple: service role stores one token per user; a later sign-in replaces it', `${asService} select save_apple_token('${AT1}','com.jackroseman.pushupcounter','r1-old'); select save_apple_token('${AT1}','com.jackroseman.pushupcounter','r1'); select save_apple_token('${AT2}','com.jackroseman.pushupcounter.dev','r2'); reset role; select (select count(*) from private.apple_tokens where user_id='${AT1}')::int at1_rows, (select refresh_token from private.apple_tokens where user_id='${AT1}') at1_token, (select client_id from private.apple_tokens where user_id='${AT2}') at2_client, (select count(*) from private.apple_token_revocations)::int queued;`],
  ['apple: empty tokens are refused (expect ERR)', `${asService} select save_apple_token('${AT3}','com.jackroseman.pushupcounter',''); reset role;`],
  ['apple: users cannot store tokens (expect ERR)', `${as(AT1)} select save_apple_token('${AT1}','com.jackroseman.pushupcounter','mine'); reset role;`],
  ['apple: anon cannot store tokens (expect ERR)', `set role anon; select save_apple_token('${AT1}','com.jackroseman.pushupcounter','x'); reset role;`],
  ["apple: users cannot read anyone's tokens (expect ERR)", `${as(AT2)} select refresh_token from private.apple_tokens; reset role;`],
  ['apple: users cannot read the revocation queue (expect ERR)', `${as(AT2)} select refresh_token from private.apple_token_revocations; reset role;`],
  ['apple: users cannot lease revocations (expect ERR)', `${as(AT2)} select * from lease_apple_revocations(50); reset role;`],
  ['apple: users cannot settle revocations (expect ERR)', `${as(AT2)} select settle_apple_revocations('{}'::bigint[], '{}'::bigint[]); reset role;`],
  ['apple: deleting an account queues its token and still succeeds', `${as(AT1)} select delete_my_account(); reset role; select (select count(*) from auth.users where id='${AT1}')::int users, (select count(*) from private.apple_tokens where user_id='${AT1}')::int tokens, (select count(*) from private.apple_token_revocations where refresh_token='r1' and client_id='com.jackroseman.pushupcounter')::int queued_r1, (select count(*) from private.apple_token_revocations)::int queued, (select count(*) from private.apple_tokens where user_id='${AT2}')::int other_user_tokens;`],
  ['apple: deleting an account with no token still succeeds and queues nothing', `${as(AT3)} select delete_my_account(); reset role; select (select count(*) from auth.users where id='${AT3}')::int users, (select count(*) from private.apple_token_revocations)::int queued;`],
  ['apple: lease hands each due row out once; settle deletes revoked rows and backs off failed ones', `${as(AT2)} select delete_my_account(); reset role; ${asService} select count(*)::int first_lease from lease_apple_revocations(50); select count(*)::int second_lease from lease_apple_revocations(50); reset role; select set_config('t.r1', (select id::text from private.apple_token_revocations where refresh_token='r1'), false), set_config('t.r2', (select id::text from private.apple_token_revocations where refresh_token='r2'), false); ${asService} select settle_apple_revocations(array[current_setting('t.r1')::bigint], array[current_setting('t.r2')::bigint]); reset role; select (select count(*) from private.apple_token_revocations)::int left_rows, (select refresh_token from private.apple_token_revocations) left_token, (select attempts from private.apple_token_revocations) attempts, (select leased_until > now() + interval '50 minutes' from private.apple_token_revocations) backed_off; ${asService} select count(*)::int while_backing_off from lease_apple_revocations(50); reset role;`],
  ['apple: a row that keeps failing is dropped', `update private.apple_token_revocations set attempts = 20, leased_until = null; ${asService} select count(*)::int leased from lease_apple_revocations(50); reset role; select count(*)::int left_rows from private.apple_token_revocations;`],
  ['apple: users cannot register the apple-token url (expect ERR)', `${as(A)} select register_apple_token_url('https://evil.example/x'); reset role;`],
  ['apple: service role registers the apple-token url', `${asService} select register_apple_token_url('https://example.supabase.co/functions/v1/apple-token'); reset role; select value from private.server_config where key='apple_token_url';`],
);
Object.assign(checks, {
  'apple: service role stores one token per user; a later sign-in replaces it': (r) => {
    const x = r[r.length - 1][0];
    ok(x.at1_rows === 1 && x.at1_token === 'r1' && x.at2_client === 'com.jackroseman.pushupcounter.dev' && x.queued === 0, JSON.stringify(x));
  },
  'apple: deleting an account queues its token and still succeeds': (r) => {
    const x = r[r.length - 1][0];
    ok(x.users === 0 && x.tokens === 0 && x.queued_r1 === 1 && x.queued === 1 && x.other_user_tokens === 1, JSON.stringify(x));
  },
  'apple: deleting an account with no token still succeeds and queues nothing': (r) => {
    const x = r[r.length - 1][0];
    ok(x.users === 0 && x.queued === 1, JSON.stringify(x));
  },
  'apple: lease hands each due row out once; settle deletes revoked rows and backs off failed ones': (r) => {
    const first = r.find((rows) => rows[0] && 'first_lease' in rows[0])?.[0];
    const second = r.find((rows) => rows[0] && 'second_lease' in rows[0])?.[0];
    const left = r.find((rows) => rows[0] && 'left_rows' in rows[0])?.[0];
    const again = r[r.length - 1][0];
    ok(first?.first_lease === 2 && second?.second_lease === 0, 'lease ' + JSON.stringify({ first, second }));
    ok(left?.left_rows === 1 && left.left_token === 'r2' && left.attempts === 1 && left.backed_off === true, 'settle ' + JSON.stringify(left));
    ok(again.while_backing_off === 0, 'released too early ' + JSON.stringify(again));
  },
  'apple: a row that keeps failing is dropped': (r) => {
    ok(r[0][0].leased === 0 && r[1][0].left_rows === 0, JSON.stringify(r));
  },
  'apple: service role registers the apple-token url': (r) => {
    ok(r[r.length - 1][0].value === 'https://example.supabase.co/functions/v1/apple-token', JSON.stringify(r));
  },
});

const NF='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa10f', NF2='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa20f';
steps.push(
  ['names: setup filter users', `insert into auth.users values ('${NF}'),('${NF2}');`],
  ['names: a normal username and display name still save', `${as(NF)} insert into profiles(id,username,display_name) values ('${NF}','nfilter','Jack'); reset role; select username, display_name from profiles where id='${NF}';`],
  ['names: blocked username is rejected (expect ERR)', `${as(NF2)} insert into profiles(id,username) values ('${NF2}','admin'); reset role;`],
  ['names: blocked display name is rejected (expect ERR)', `${as(NF)} update profiles set display_name='fuck' where id='${NF}'; reset role;`],
  ['names: reserved product name is rejected (expect ERR)', `${as(NF)} update profiles set display_name='Rep Royale' where id='${NF}'; reset role;`],
  ['names: timezone update still works', `${as(NF)} update profiles set time_zone='Europe/Paris' where id='${NF}'; select display_name, time_zone from profiles where id='${NF}'; reset role;`],
  ['names: username_available still only checks format and uniqueness', `${as(NF)} select username_available('admin') free_reserved, username_available('nfilter') taken, username_available('fresh_name') free; reset role;`],
  ['names: check_violation message is generic', `${as(NF)}
do $names$
begin
  update public.profiles set display_name = 'fuck' where id = '${NF}';
  raise exception 'blocked display name was accepted';
exception
  when check_violation then
    if sqlerrm <> 'That name is not allowed.' then
      raise exception 'wrong message: %', sqlerrm;
    end if;
  when others then
    raise exception 'wrong err % %', sqlstate, sqlerrm;
end;
$names$;
reset role;
select display_name from profiles where id='${NF}';`],
  ['names: grandfathered blocked name can still change other columns', `
alter table public.profiles disable trigger profiles_name_filter;
insert into auth.users values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa30f');
insert into public.profiles(id,username,display_name,time_zone)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa30f','badnamex','fuck','UTC');
alter table public.profiles enable trigger profiles_name_filter;
select set_config('request.jwt.claim.role','authenticated',false);
set role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa30f',false);
update public.profiles set time_zone = 'America/New_York' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa30f';
reset role;
select set_config('request.jwt.claim.role','',false);
select display_name, time_zone from public.profiles where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa30f';`],
  ['names: grandfathered row cannot set a new blocked display name (expect ERR)', `
select set_config('request.jwt.claim.role','authenticated',false);
set role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa30f',false);
update public.profiles set display_name = 'admin' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa30f';
reset role;`],
  ['names: replica role can insert a blocked name, as staging sync does', `
set session_replication_role = replica;
insert into auth.users values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa40f');
insert into public.profiles(id,username,display_name) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa40f','syncadmin','admin');
set session_replication_role = origin;
select username from public.profiles where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa40f';`],
);
Object.assign(checks, {
  'names: a normal username and display name still save': (r) => ok(r[0][0].username === 'nfilter' && r[0][0].display_name === 'Jack', JSON.stringify(r)),
  'names: timezone update still works': (r) => ok(r[0][0].display_name === 'Jack' && r[0][0].time_zone === 'Europe/Paris', JSON.stringify(r)),
  'names: username_available still only checks format and uniqueness': (r) => ok(r[0][0].free_reserved === true && r[0][0].taken === false && r[0][0].free === true, JSON.stringify(r[0])),
  'names: check_violation message is generic': (r) => ok(r[0][0].display_name === 'Jack', JSON.stringify(r)),
  'names: grandfathered blocked name can still change other columns': (r) => ok(r[0][0].display_name === 'fuck' && r[0][0].time_zone === 'America/New_York', JSON.stringify(r)),
  'names: replica role can insert a blocked name, as staging sync does': (r) => ok(r[0][0].username === 'syncadmin', JSON.stringify(r)),
});

// #104 / RFC 0010: report a person, review, and keep removed Apple IDs out.
const RA = '51515151-5151-4515-8515-515151515151', RB = '52525252-5252-4525-8525-525252525252', RC = '53535353-5353-4535-8535-535353535353';
const RD = '54545454-5454-4545-8545-545454545454', RE = '55555555-5555-4555-8555-555555555555', RZ = '56565656-5656-4565-8565-565656565656';
const RF = '57575757-5757-4575-8575-575757575757', RG = '58585858-5858-4585-8585-585858585858';
// The in-app support address must match the contact address the site and the app config use.
const siteContactEmail = JSON.parse(fs.readFileSync(new URL('../../src/config/site.json', import.meta.url), 'utf8')).contactEmail;
const rs = (r, key) => r.find((x) => x[0] && key in x[0]) ?? [];
const reportsOf = (where) => `select id, status, action, reporter_id, reported_id, reported_username, reported_display_name, reason, context, challenge_id, resolution_note from private.user_reports where ${where} order by id;`;
steps.push(
  ['report: the seeded settings match the offline defaults bundled in the app', `select value from app_settings where key = 'report_settings';`],
  ['support email: the seeded address was moved onto the site domain', `select value ->> 'support_email' as support_email from app_settings where key = 'report_settings';`],
  ['support email: an address someone set by hand is left alone, and running the migration twice changes nothing', `update app_settings set value = jsonb_set(value, '{support_email}', '"owner@example.com"') where key = 'report_settings';
    ${fs.readFileSync(new URL('../migrations/20261203170000_support_email_on_domain.sql', import.meta.url), 'utf8')}
    select value ->> 'support_email' as support_email from app_settings where key = 'report_settings';`],
  ['support email: an address still on the old personal mailbox domain is replaced', `update app_settings set value = jsonb_set(value, '{support_email}', '"old@yahoo.com"') where key = 'report_settings';
    ${fs.readFileSync(new URL('../migrations/20261203170000_support_email_on_domain.sql', import.meta.url), 'utf8')}
    ${fs.readFileSync(new URL('../migrations/20261203170000_support_email_on_domain.sql', import.meta.url), 'utf8')}
    select value ->> 'support_email' as support_email, value -> 'per_day' as per_day from app_settings where key = 'report_settings';`],
  ['report: setup users', `insert into auth.users values ('${RA}'),('${RB}'),('${RC}'),('${RD}'),('${RE}'),('${RZ}'),('${RF}'),('${RG}');
    insert into auth.identities (user_id, provider, provider_id, identity_data) values ('${RB}','apple','apple-sub-b','{"sub":"apple-sub-b"}'), ('${RD}','apple','apple-sub-d','{"sub":"apple-sub-d"}');
    ${as(RA)} insert into profiles(id,username) values ('${RA}','rep_a'); reset role;
    ${as(RB)} insert into profiles(id,username,display_name) values ('${RB}','target_b','Bad Name'); reset role;
    ${as(RC)} insert into profiles(id,username) values ('${RC}','rep_c'); reset role;
    ${as(RD)} insert into profiles(id,username,display_name) values ('${RD}','target_d','Dee'); reset role;
    ${as(RE)} insert into profiles(id,username) values ('${RE}','rep_e'); reset role;
    select count(*)::int as n from profiles where id in ('${RA}','${RB}','${RC}','${RD}','${RE}');`],
  ['report: a person with a profile can report someone and the row keeps the name as it was', `${as(RA)} select report_user('${RB}', 'harassment', 'profile'); reset role;
    update profiles set display_name = 'Changed' where id = '${RB}';
    ${reportsOf(`reporter_id = '${RA}'`)}`],
  ['report: reporting the same person for the same reason again adds nothing', `${as(RA)} select report_user('${RB}', 'harassment', 'search'); reset role; select count(*)::int as n from private.user_reports where reporter_id = '${RA}' and reported_id = '${RB}';`],
  ['report: another reason about the same person is its own report', `${as(RA)} select report_user('${RB}', 'spam', 'request'); reset role; select reason from private.user_reports where reporter_id = '${RA}' and reported_id = '${RB}' order by id;`],
  ['report: reporting yourself fails (expect ERR)', `${as(RA)} select report_user('${RA}', 'harassment', 'profile'); reset role;`],
  ['report: reporting a person who does not exist fails (expect ERR)', `${as(RA)} select report_user('00000000-0000-4000-8000-000000005e0e', 'harassment', 'profile'); reset role;`],
  ['report: a null person fails (expect ERR)', `${as(RA)} select report_user(null, 'harassment', 'profile'); reset role;`],
  ['report: an unknown reason fails (expect ERR)', `${as(RA)} select report_user('${RD}', 'cheating', 'profile'); reset role;`],
  ['report: an unknown context fails (expect ERR)', `${as(RA)} select report_user('${RD}', 'harassment', 'somewhere'); reset role;`],
  ['report: someone without a profile cannot report (expect ERR)', `${as(RZ)} select report_user('${RD}', 'harassment', 'profile'); reset role;`],
  ['report: signed out cannot report (expect ERR)', `set role anon; select report_user('${RD}', 'harassment', 'profile'); reset role;`],
  ['report: a challenge that does not exist is dropped, not stored', `${as(RC)} select report_user('${RD}', 'other', 'challenge', '00000000-0000-4000-8000-000000005e1e'); reset role; select challenge_id, context from private.user_reports where reporter_id = '${RC}';`],
  ['report: a real challenge is kept on the report', `insert into challenges(id,created_by,mode,kind,metric,invite_expires_at,ends_at) values ('5a5a5a5a-5a5a-45a5-85a5-5a5a5a5a5a5a','${RD}','async','best_set','rep_count',now()+interval '1 day',now()+interval '1 day');
    ${as(RE)} select report_user('${RD}', 'offensive_name', 'challenge', '5a5a5a5a-5a5a-45a5-85a5-5a5a5a5a5a5a'); reset role; select challenge_id, context from private.user_reports where reporter_id = '${RE}';`],
  ['report: a signed-in person can look up the creator of a challenge invite link', `insert into challenge_invite_links(token, challenge_id, created_by, max_uses, expires_at) values ('abc123tok', '5a5a5a5a-5a5a-45a5-85a5-5a5a5a5a5a5a', '${RD}', 1, now() + interval '1 day');
    ${as(RE)} select invite_creator('ABC123tok') as creator; reset role;`],
  ['report: the creator cannot look themselves up (expect ERR)', `${as(RD)} select invite_creator('abc123tok'); reset role;`],
  ['report: an unknown invite token fails (expect ERR)', `${as(RE)} select invite_creator('nope'); reset role;`],
  ['report: signed out cannot look up an invite creator (expect ERR)', `set role anon; select invite_creator('abc123tok'); reset role;`],
  ['report: the daily limit comes from settings, and a retry of an open report still works at the limit', `
    update app_settings set value = jsonb_set(value, '{per_day}', '3') where key = 'report_settings';
    ${as(RA)} select report_user('${RB}', 'other', 'profile'); reset role;
    select count(*)::int as at_limit from private.user_reports where reporter_id = '${RA}';
    ${as(RA)} select report_user('${RB}', 'other', 'profile'); reset role;
    select count(*)::int as still_three from private.user_reports where reporter_id = '${RA}';`],
  ['report: a report over the limit fails with the limit message', `${as(RA)}
do $lim$
begin
  perform public.report_user('${RD}', 'spam', 'profile');
  raise exception 'limit was not enforced';
exception
  when others then
    if sqlerrm <> 'too many reports today' then raise exception 'wrong error: %', sqlerrm; end if;
end;
$lim$;
reset role;
select count(*)::int as still_three from private.user_reports where reporter_id = '${RA}';`],
  ['report: the next day the same person can report again', `update private.user_reports set created_at = now() - interval '2 days' where reporter_id = '${RA}';
    ${as(RA)} select report_user('${RD}', 'spam', 'profile'); reset role;
    select count(*)::int as next_day from private.user_reports where reporter_id = '${RA}';
    update app_settings set value = jsonb_set(value, '{per_day}', '20') where key = 'report_settings';`],
  ['report: the reporter cannot read reports (expect ERR)', `${as(RA)} select * from private.user_reports; reset role;`],
  ['report: the reported person cannot read reports (expect ERR)', `${as(RB)} select * from private.user_reports; reset role;`],
  ['report: the app cannot read the review queue (expect ERR)', `${as(RA)} select * from private.report_queue; reset role;`],
  ['report: the app cannot resolve a report (expect ERR)', `${as(RA)} select private.resolve_report(1, 'dismiss', null); reset role;`],
  ['report: the review queue lists open reports, oldest first, with the other open reports on the same person', `
    select id, created_at, reporter_username, reported_username, reported_display_name, current_display_name, other_open_reports from private.report_queue;`],
  ['report: a reporter who deletes their account leaves the report behind', `${as(RC)} select delete_my_account(); reset role;
    select reporter_id, reported_id, status from private.user_reports where reported_id = '${RD}' and reason = 'other';`],
  ['report: dismiss closes one report and changes nothing else', `
    select set_config('t.dis', (select id::text from private.user_reports where reporter_id = '${RE}'), false);
    select private.resolve_report(current_setting('t.dis')::bigint, 'dismiss', ' not a problem ');
    select id, status, action, resolution_note, resolved_at is not null as resolved from private.user_reports where id = current_setting('t.dis')::bigint;
    select count(*)::int as open_on_d, (select username::text from profiles where id = '${RD}') as d_name from private.user_reports where reported_id = '${RD}' and status = 'open';`],
  ['report: a closed report cannot be resolved again (expect ERR)', `select private.resolve_report(${'(select id from private.user_reports where status = \'dismissed\' limit 1)'}, 'dismiss', null);`],
  ['report: an unknown action fails (expect ERR)', `select private.resolve_report((select id from private.user_reports where status = 'open' limit 1), 'ban_forever', null);`],
  ['report: reset name clears the display name, sets a valid unique username, and closes every open report on that person', `
    insert into private.user_reports (reporter_id, reported_id, reported_username, reason, context) values ('${RE}','${RD}','target_d','harassment','profile');
    select set_config('t.reset', (select id::text from private.user_reports where reported_id = '${RD}' and status = 'open' order by id limit 1), false);
    select private.resolve_report(current_setting('t.reset')::bigint, 'reset_name', 'name was offensive');
    select username::text as username, display_name from profiles where id = '${RD}';
    select status, action, resolution_note from private.user_reports where reported_id = '${RD}' and status <> 'dismissed' order by id;
    select count(*)::int as open_on_d from private.user_reports where reported_id = '${RD}' and status = 'open';
    select count(*)::int as b_still_open from private.user_reports where reported_id = '${RB}' and status = 'open';
    select count(*)::int as profiles_left from profiles where id = '${RD}';`],
  ['report: remove deletes the account, queues the Apple token, bans the Apple ID, and closes every open report on that person', `
    ${asService} select save_apple_token('${RB}','com.jackroseman.pushupcounter','tok-b'); reset role;
    select private.resolve_report((select id from private.user_reports where reported_id = '${RB}' and status = 'open' order by id limit 1), 'remove', 'harassment');
    select (select count(*) from auth.users where id = '${RB}')::int as users, (select count(*) from profiles where id = '${RB}')::int as profiles,
           (select count(*) from private.banned_identities where provider = 'apple' and subject = 'apple-sub-b')::int as banned,
           (select count(*) from private.banned_identities where subject = 'apple-sub-d')::int as other_banned,
           (select count(*) from private.apple_token_revocations where refresh_token = 'tok-b')::int as token_queued;
    select status, action, reported_id, reported_username, reported_display_name from private.user_reports where reporter_id = '${RA}' and reason in ('harassment','spam','other') and reported_username = 'target_b' order by id;`],
  ['report: a new account with the removed Apple ID cannot pick a username (expect ERR)', `insert into auth.identities (user_id, provider, provider_id, identity_data) values ('${RF}','apple','apple-sub-b','{"sub":"apple-sub-b"}');
    ${as(RF)} insert into profiles(id,username) values ('${RF}','comeback'); reset role;`],
  ['report: a different Apple ID still signs up', `insert into auth.identities (user_id, provider, provider_id, identity_data) values ('${RG}','apple','apple-sub-g','{"sub":"apple-sub-g"}');
    ${as(RG)} insert into profiles(id,username) values ('${RG}','newcomer'); reset role; select username::text from profiles where id = '${RG}';`],
  ['report: resetting a name on an account that is already gone fails (expect ERR)', `select private.resolve_report((select id from private.user_reports where reported_id is null and status = 'open' limit 1), 'remove', null);`],
  ['report: alerts are leased once, newest unsent first never skipped, and carry the label', `
    select count(*)::int as unalerted from private.user_reports where alerted_at is null;
    ${asService} select id, reason, reason_label, context, reporter_username, reported_username from lease_report_alerts(50) order by id; reset role;
    ${asService} select count(*)::int as second_lease from lease_report_alerts(50); reset role;
    select count(*)::int as leased, min(alert_attempts)::int as min_attempts from private.user_reports where alert_leased_until > now();`],
  ['report: settling marks sent reports and backs failed ones off', `
    select set_config('t.s', (select min(id)::text from private.user_reports where alert_leased_until is not null), false);
    select set_config('t.f', (select max(id)::text from private.user_reports where alert_leased_until is not null), false);
    ${asService} select settle_report_alerts(array[current_setting('t.s')::bigint], array[current_setting('t.f')::bigint]); reset role;
    select (select alerted_at is not null from private.user_reports where id = current_setting('t.s')::bigint) as sent_marked,
           (select alerted_at is null and alert_leased_until > now() + interval '5 minutes' from private.user_reports where id = current_setting('t.f')::bigint) as failed_backed_off;
    ${asService} select count(*)::int as lease_while_backing_off from lease_report_alerts(50); reset role;`],
  ['report: a report that keeps failing is no longer leased', `update private.user_reports set alert_attempts = 20, alert_leased_until = null where alerted_at is null;
    ${asService} select count(*)::int as leased from lease_report_alerts(50); reset role; select private.has_due_report_alerts() as due;`],
  ['report: the app cannot lease alerts (expect ERR)', `${as(RA)} select * from lease_report_alerts(5); reset role;`],
  ['report: the app cannot settle alerts (expect ERR)', `${as(RA)} select settle_report_alerts('{}'::bigint[], '{}'::bigint[]); reset role;`],
  ['report: signed out cannot lease alerts (expect ERR)', `set role anon; select * from lease_report_alerts(5); reset role;`],
  ['report: the app cannot register the alert url (expect ERR)', `${as(RA)} select register_report_alert_url('https://evil.example/x'); reset role;`],
  ['report: the service role registers the alert url, and only https', `${asService} select register_report_alert_url('https://example.supabase.co/functions/v1/report-alert'); reset role; select value from private.server_config where key = 'report_alert_url';`],
  ['report: a url that is not https is refused (expect ERR)', `${asService} select register_report_alert_url('http://example.com/x'); reset role;`],
);
Object.assign(checks, {
  'report: the seeded settings match the offline defaults bundled in the app': (r) => {
    const v = r[0][0].value;
    const src = fs.readFileSync(new URL('../../src/backend/appSettings.ts', import.meta.url), 'utf8');
    for (const x of v.reasons) ok(src.includes(`{ key: '${x.key}', label: '${x.label}' }`), `src/backend/appSettings.ts is missing the report reason ${JSON.stringify(x)}. Change both together.`);
    ok(src.includes(`reviewHours: ${v.review_hours},`), 'src/backend/appSettings.ts reviewHours differs from report_settings.review_hours. Change both together.');
    ok(v.reasons.length === 4 && v.per_day === 20, JSON.stringify(v));
  },
  'support email: the seeded address was moved onto the site domain': (r) => ok(r[r.length - 1][0].support_email === siteContactEmail, JSON.stringify(r)),
  'support email: an address someone set by hand is left alone, and running the migration twice changes nothing': (r) => ok(r[r.length - 1][0].support_email === 'owner@example.com', JSON.stringify(r)),
  'support email: an address still on the old personal mailbox domain is replaced': (r) => ok(r[r.length - 1][0].support_email === siteContactEmail && Number(r[r.length - 1][0].per_day) === 20, JSON.stringify(r)),
  'report: setup users': (r) => ok(r[0][0].n === 5, JSON.stringify(r)),
  'report: a person with a profile can report someone and the row keeps the name as it was': (r) => {
    const x = r[r.length - 1];
    ok(x.length === 1 && x[0].reported_username === 'target_b' && x[0].reported_display_name === 'Bad Name' && x[0].status === 'open'
      && x[0].reason === 'harassment' && x[0].context === 'profile' && x[0].reported_id === RB && x[0].reporter_id === RA, JSON.stringify(x));
  },
  'report: reporting the same person for the same reason again adds nothing': (r) => ok(r[r.length - 1][0].n === 1, JSON.stringify(r)),
  'report: another reason about the same person is its own report': (r) => ok(r[r.length - 1].map((x) => x.reason).join() === 'harassment,spam', JSON.stringify(r)),
  'report: a challenge that does not exist is dropped, not stored': (r) => ok(r[r.length - 1].length === 1 && r[r.length - 1][0].challenge_id === null && r[r.length - 1][0].context === 'challenge', JSON.stringify(r)),
  'report: a signed-in person can look up the creator of a challenge invite link': (r) => ok(rs(r, 'creator')[0].creator === RD, JSON.stringify(r)),
  'report: a real challenge is kept on the report': (r) => ok(r[r.length - 1][0].challenge_id === '5a5a5a5a-5a5a-45a5-85a5-5a5a5a5a5a5a', JSON.stringify(r)),
  'report: the daily limit comes from settings, and a retry of an open report still works at the limit': (r) => {
    const m = Object.assign({}, ...r.flat());
    ok(m.at_limit === 3 && m.still_three === 3, JSON.stringify(r));
  },
  'report: a report over the limit fails with the limit message': (r) => ok(r[0][0].still_three === 3, JSON.stringify(r)),
  'report: the next day the same person can report again': (r) => ok(rs(r, 'next_day')[0].next_day === 4, JSON.stringify(r)),
  'report: the review queue lists open reports, oldest first, with the other open reports on the same person': (r) => {
    const q = r[0];
    ok(q.length >= 4, JSON.stringify(q));
    const b = q.filter((x) => x.reported_username === 'target_b');
    ok(b.length === 3 && b.every((x) => x.other_open_reports === 2 && x.reporter_username === 'rep_a'), JSON.stringify(b));
    ok(b[0].reported_display_name === 'Bad Name' && b[0].current_display_name === 'Changed', 'snapshot differs from current name: ' + JSON.stringify(b[0]));
    ok(q.every((x, i) => i === 0 || new Date(x.created_at) >= new Date(q[i - 1].created_at)), 'oldest first');
  },
  'report: a reporter who deletes their account leaves the report behind': (r) => {
    const x = rs(r, 'reporter_id');
    ok(x.length === 1 && x[0].reporter_id === null && x[0].reported_id === RD && x[0].status === 'open', JSON.stringify(r));
  },
  'report: dismiss closes one report and changes nothing else': (r) => {
    const d = rs(r, 'resolved')[0];
    ok(d.status === 'dismissed' && d.action === null && d.resolution_note === 'not a problem' && d.resolved === true, JSON.stringify(d));
    const o = rs(r, 'open_on_d')[0];
    ok(o.open_on_d >= 2 && o.d_name === 'target_d', JSON.stringify(o));
  },
  'report: reset name clears the display name, sets a valid unique username, and closes every open report on that person': (r) => {
    ok(/^player_[0-9a-f]{6}$/.test(rs(r, 'username')[0].username) && rs(r, 'username')[0].display_name === null, JSON.stringify(r));
    const st = rs(r, 'action');
    ok(st.length >= 2 && st.every((x) => x.status === 'actioned' && x.action === 'reset_name'), JSON.stringify(r));
    ok(st.some((x) => x.resolution_note === 'name was offensive'), JSON.stringify(r));
    ok(rs(r, 'open_on_d')[0].open_on_d === 0 && rs(r, 'b_still_open')[0].b_still_open === 3 && rs(r, 'profiles_left')[0].profiles_left === 1, JSON.stringify(r));
  },
  'report: remove deletes the account, queues the Apple token, bans the Apple ID, and closes every open report on that person': (r) => {
    const a = rs(r, 'banned')[0];
    ok(a.users === 0 && a.profiles === 0 && a.banned === 1 && a.other_banned === 0 && a.token_queued === 1, JSON.stringify(a));
    const rows = rs(r, 'action');
    ok(rows.length === 3 && rows.every((x) => x.status === 'actioned' && x.action === 'remove' && x.reported_id === null
      && x.reported_username === 'target_b'), JSON.stringify(rows));
    ok(rows[0].reported_display_name === 'Bad Name' && rows[1].reported_display_name === 'Changed', 'each report keeps the name its reporter saw: ' + JSON.stringify(rows));
  },
  'report: a different Apple ID still signs up': (r) => ok(r[0][0].username === 'newcomer', JSON.stringify(r)),
  'report: alerts are leased once, newest unsent first never skipped, and carry the label': (r) => {
    const unalerted = r[0][0].unalerted;
    const first = r[1];
    ok(first.length === unalerted && unalerted >= 5, JSON.stringify([unalerted, first.length]));
    ok(first.some((x) => x.reason === 'offensive_name' && x.reason_label === 'Offensive or inappropriate name' && x.context === 'challenge'), JSON.stringify(first));
    ok(first.some((x) => x.reporter_username === '(deleted)'), 'a deleted reporter reads as (deleted)');
    ok(r[2][0].second_lease === 0, JSON.stringify(r[2]));
    ok(r[3][0].leased === unalerted && r[3][0].min_attempts === 1, JSON.stringify(r[3]));
  },
  'report: settling marks sent reports and backs failed ones off': (r) => {
    const m = rs(r, 'sent_marked')[0];
    ok(m.sent_marked === true && m.failed_backed_off === true, JSON.stringify(r));
    ok(rs(r, 'lease_while_backing_off')[0].lease_while_backing_off === 0, JSON.stringify(r));
  },
  'report: a report that keeps failing is no longer leased': (r) => ok(r[0][0].leased === 0 && r[1][0].due === false, JSON.stringify(r)),
  'report: the service role registers the alert url, and only https': (r) => ok(r[r.length - 1][0].value === 'https://example.supabase.co/functions/v1/report-alert', JSON.stringify(r)),
});

// my_rep_totals: Week / Month / Year chart buckets and the period total (#156-#158).
const RT = 'e1e1e1e1-0001-4e1e-8e1e-e1e1e1e1e1e1', RN = 'e1e1e1e1-0002-4e1e-8e1e-e1e1e1e1e1e1', RX = 'e1e1e1e1-0003-4e1e-8e1e-e1e1e1e1e1e1';
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
const addDays = (iso, n) => dayOf(Date.parse(`${iso}T12:00:00Z`) + n * 86400000);
const utcToday = dayOf(Date.now());
const mondayOf = (iso) => addDays(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));
const monthFirst = (iso) => `${iso.slice(0, 7)}-01`;
const yearFirst = (iso) => `${iso.slice(0, 4)}-01-01`;
const prevMonthLast = addDays(monthFirst(utcToday), -1);
const prevYearLast = addDays(yearFirst(utcToday), -1);
const prevSunday = addDays(mondayOf(utcToday), -1);
const at = (iso, time) => Date.parse(`${iso}T${time}Z`);
// Sets in UTC for user RT (profile zone UTC). Each id -> [reps, local date it should land on].
const rtSets = {
  'rt-now': [10, utcToday, Date.now() - 60000],
  'rt-mon-start': [3, mondayOf(utcToday), at(mondayOf(utcToday), '00:00:00')],
  'rt-prev-sun-end': [5, prevSunday, at(prevSunday, '23:59:59')],
  'rt-month-start': [7, monthFirst(utcToday), at(monthFirst(utcToday), '00:00:00')],
  'rt-prev-month-end': [11, prevMonthLast, at(prevMonthLast, '23:59:59')],
  'rt-year-start': [13, yearFirst(utcToday), at(yearFirst(utcToday), '00:00:00')],
  'rt-prev-year-end': [17, prevYearLast, at(prevYearLast, '23:59:59')],
};
const rtTotal = (from, toExclusive) => Object.values(rtSets).filter(([, d]) => d >= from && d < toExclusive).reduce((n, [reps]) => n + reps, 0);
const weekFrom = mondayOf(utcToday);
const monthTo = monthFirst(addDays(monthFirst(utcToday), 32));
const yearTo = `${Number(utcToday.slice(0, 4)) + 1}-01-01`;
const totalsDoc = (r) => {
  const row = r.map((set) => set[0]).reverse().find((x) => x && x.t != null);
  return typeof row.t === 'string' ? JSON.parse(row.t) : row.t;
};
const rangeTotals = (user, range) => `${as(user)} select public.my_rep_totals('${range}') as t; reset role;`;
steps.push(
  ['rep totals: setup users', `insert into auth.users values ('${RT}'),('${RN}'),('${RX}');
    ${as(RT)} insert into profiles(id, username, time_zone) values ('${RT}', 'rtutc', 'UTC'); reset role;
    ${as(RN)} insert into profiles(id, username, time_zone) values ('${RN}', 'rtauck', 'Pacific/Auckland'); reset role;
    ${as(RX)} insert into profiles(id, username, time_zone) values ('${RX}', 'rtother', 'UTC'); reset role;
    ${Object.entries(rtSets).map(([id, [reps, , start]]) => solo(id, reps, RT, { start })).join('\n')}
    ${solo('rt-other', 99, RX)}`],
  ['rep totals: anon cannot call it (expect ERR)', `set role anon; select public.my_rep_totals('week'); reset role;`],
  ['rep totals: an unknown range is rejected (expect ERR)', `${as(RT)} select public.my_rep_totals('decade'); reset role;`],
  ['rep totals: a user without a username is rejected (expect ERR)', `insert into auth.users values ('e1e1e1e1-0009-4e1e-8e1e-e1e1e1e1e1e1'); ${as('e1e1e1e1-0009-4e1e-8e1e-e1e1e1e1e1e1')} select public.my_rep_totals('week'); reset role;`],
  ['rep totals: week is Monday to Sunday, with the Sunday before and nothing else left out', rangeTotals(RT, 'week')],
  ['rep totals: month covers the first to the last day only', rangeTotals(RT, 'month')],
  ['rep totals: year has twelve months and stops at New Year', rangeTotals(RT, 'year')],
  ['rep totals: year total plus earlier years is Lifetime', `${as(RT)} select (public.my_rep_totals('year')->>'total')::int as year_total, (public.my_progress()->>'lifetimeReps')::int as lifetime; reset role;`],
  ['rep totals: a set recorded in another zone lands on its own local date', `${as(RN)} select public.my_rep_totals('week')->>'today' as today; reset role;
    ${solo('rn-late', 4, RN, { start: Date.now() - 2 * 3600000 })}
    ${rangeTotals(RN, 'week')}`],
  ['rep totals: a deleted set drops out of every range', `${delSet(RT, 'rt-now')} ${rangeTotals(RT, 'week')} ${rangeTotals(RT, 'month')} ${rangeTotals(RT, 'year')}`],
  ['rep totals: someone else cannot see these sets', rangeTotals(RX, 'year')],
);
Object.assign(checks, {
  'rep totals: week is Monday to Sunday, with the Sunday before and nothing else left out': (r) => {
    const t = totalsDoc(r);
    ok(t.range === 'week' && t.today === utcToday, 'doc ' + JSON.stringify(t));
    ok(t.buckets.length === 7 && t.buckets[0].key === weekFrom && t.buckets[6].key === addDays(weekFrom, 6), 'days ' + JSON.stringify(t.buckets.map((b) => b.key)));
    ok(Number(t.total) === rtTotal(weekFrom, addDays(weekFrom, 7)), `week total ${t.total} vs ${rtTotal(weekFrom, addDays(weekFrom, 7))}`);
    ok(t.buckets.reduce((n, b) => n + b.reps, 0) === Number(t.total), 'buckets add up to the total');
    ok(t.buckets.every((b) => b.key !== prevSunday || b.reps === 0), 'Sunday before is in this week');
  },
  'rep totals: month covers the first to the last day only': (r) => {
    const t = totalsDoc(r);
    const from = monthFirst(utcToday);
    ok(t.buckets[0].key === from && t.buckets.at(-1).key === addDays(monthTo, -1), 'days ' + t.buckets.length);
    ok(Number(t.total) === rtTotal(from, monthTo), `month total ${t.total} vs ${rtTotal(from, monthTo)}`);
    ok(t.buckets.reduce((n, b) => n + b.reps, 0) === Number(t.total), 'buckets add up');
    ok(t.buckets.find((b) => b.key === from).reps >= 7, 'first-of-month set at 00:00:00 is on day 1');
  },
  'rep totals: year has twelve months and stops at New Year': (r) => {
    const t = totalsDoc(r);
    const from = yearFirst(utcToday);
    ok(t.buckets.length === 12 && t.buckets[0].key === from.slice(0, 7) && t.buckets[11].key === `${from.slice(0, 4)}-12`, 'months ' + JSON.stringify(t.buckets.map((b) => b.key)));
    ok(Number(t.total) === rtTotal(from, yearTo), `year total ${t.total} vs ${rtTotal(from, yearTo)}`);
    ok(t.buckets.reduce((n, b) => n + b.reps, 0) === Number(t.total), 'buckets add up');
    ok(t.buckets[0].reps >= 13, 'Jan 1 00:00:00 set is in January');
  },
  'rep totals: year total plus earlier years is Lifetime': (r) => {
    const row = r[0][0];
    const earlier = rtTotal('0000-01-01', yearFirst(utcToday));
    const all = Object.values(rtSets).reduce((n, [reps]) => n + reps, 0);
    ok(Number(row.lifetime) === all, `lifetime ${row.lifetime} vs ${all}`);
    ok(Number(row.year_total) + earlier === Number(row.lifetime), `year ${row.year_total} + earlier ${earlier} vs lifetime ${row.lifetime}`);
  },
  'rep totals: a set recorded in another zone lands on its own local date': (r) => {
    const today = r[0][0].today;
    const t = totalsDoc(r);
    ok(t.timeZone === 'Pacific/Auckland' && t.today === today, 'zone ' + JSON.stringify(t));
    const expected = new Date(Date.now() - 2 * 3600000).toLocaleDateString('en-CA', { timeZone: 'Pacific/Auckland' });
    ok(t.buckets.find((b) => b.key === expected)?.reps === 4, `set not on ${expected}: ` + JSON.stringify(t.buckets));
  },
  'rep totals: a deleted set drops out of every range': (r) => {
    const [, wk, mo, yr] = r.map((x) => x[0]);
    const docs = [wk, mo, yr].map((x) => (typeof x.t === 'string' ? JSON.parse(x.t) : x.t));
    const without = (from, to) => rtTotal(from, to) - (utcToday >= from && utcToday < to ? 10 : 0);
    ok(Number(docs[0].total) === without(weekFrom, addDays(weekFrom, 7)), 'week ' + docs[0].total);
    ok(Number(docs[1].total) === without(monthFirst(utcToday), monthTo), 'month ' + docs[1].total);
    ok(Number(docs[2].total) === without(yearFirst(utcToday), yearTo), 'year ' + docs[2].total);
  },
  'rep totals: someone else cannot see these sets': (r) => {
    const t = totalsDoc(r);
    ok(Number(t.total) === 99, 'other user total ' + t.total);
  },
});

// Year chart vs Lifetime, with the data shapes a real account has (the 626 vs 737 report): New York,
// solo sets across several months, shallow reps that don't count, a set uploaded long after it was done,
// a set recorded near local midnight, and a set in another recorded zone. Every number must come from the
// same counted reps, so the year total plus earlier years is exactly Lifetime and the buckets add up.
const RY = 'e1e1e1e1-0010-4e1e-8e1e-e1e1e1e1e1e1';
const daysAgo = (n) => Date.now() - n * 86400000;
const ryStarts = { 'ry-1': daysAgo(40), 'ry-2': daysAgo(33), 'ry-3': daysAgo(12), 'ry-4': daysAgo(5), 'ry-5': daysAgo(2) };
steps.push(
  ['year vs lifetime: setup a New York account with realistic sets', `insert into auth.users values ('${RY}');
    ${as(RY)} insert into profiles(id, username, time_zone) values ('${RY}', 'rynyc', 'America/New_York'); reset role;
    ${solo('ry-1', 5, RY, { start: ryStarts['ry-1'] })}
    ${solo('ry-2', 22, RY, { start: ryStarts['ry-2'], bottoms: [0.15, 0.3] })}
    ${solo('ry-3', 30, RY, { start: ryStarts['ry-3'] })}
    ${solo('ry-4', 12, RY, { start: ryStarts['ry-4'], extra: { timeZone: 'Asia/Tokyo' } })}
    ${solo('ry-5', 51, RY, { start: ryStarts['ry-5'] })}`],
  ['year vs lifetime: the year chart, Lifetime and the day totals add up to the same reps', `${as(RY)}
    select public.my_rep_totals('year') as t, (public.my_progress()->>'lifetimeReps')::int as lifetime,
      (select coalesce(sum(counted_reps), 0)::int from daily_totals where user_id = '${RY}') as all_days,
      (select coalesce(sum(counted_reps), 0)::int from daily_totals where user_id = '${RY}'
         and local_date < date_trunc('year', (now() at time zone 'America/New_York'))::date) as earlier_years,
      (select coalesce(sum(good_or_better_reps), 0)::int from set_metrics where user_id = '${RY}') as metrics_total; reset role;`],
);
checks['year vs lifetime: the year chart, Lifetime and the day totals add up to the same reps'] = (r) => {
  const row = r[0][0];
  const t = typeof row.t === 'string' ? JSON.parse(row.t) : row.t;
  ok(Number(row.lifetime) === Number(row.metrics_total), `lifetime ${row.lifetime} vs counted reps ${row.metrics_total}`);
  ok(Number(row.all_days) === Number(row.lifetime), `day totals ${row.all_days} vs lifetime ${row.lifetime}`);
  ok(Number(t.total) + Number(row.earlier_years) === Number(row.lifetime), `year ${t.total} + earlier ${row.earlier_years} vs lifetime ${row.lifetime}`);
  ok(t.buckets.reduce((n, b) => n + b.reps, 0) === Number(t.total), 'year buckets add up to the year total');
  ok(Number(row.lifetime) < 5 + 22 + 30 + 12 + 51, 'the shallow reps in ry-2 are not counted: ' + row.lifetime);
};
// PR A: Today / You numbers and the celebration come from my_progress_v2 / my_set_celebration.
// Sets that have not uploaded yet arrive as p_pending, so most scenarios build their history from
// pending sets with exact timestamps instead of waiting for real days to pass.
const U1 = 'fa57c0d1-0000-4000-8000-000000000001'; // UTC, custom goal 10 since 6 days ago
const U2 = 'fa57c0d2-0000-4000-8000-000000000002'; // Tokyo, no goal
const U3 = 'fa57c0d3-0000-4000-8000-000000000003'; // UTC, no goal, history comes from pending sets
const U4 = 'fa57c0d4-0000-4000-8000-000000000004'; // UTC, First 20 since 40 days ago, after a custom goal
const U5 = 'fa57c0d5-0000-4000-8000-000000000005'; // UTC, First 20 started today
const U6 = '66666666-6666-4666-8666-666666666666'; // UTC, one stored set
const U8 = '68686868-6868-4686-8686-686868686868'; // UTC, no goal, six stored sets, 1,020 reps in all
const U7 = '67676767-6767-4676-8676-676767676767'; // UTC, custom goal 10 since 6 days ago, no stored sets
const noonUtc = (daysAgo) => `((date_trunc('day', now() at time zone 'UTC') - interval '${daysAgo} days' + interval '12 hours') at time zone 'UTC')`;
const monthNoonUtc = (monthsAgo, day) => `((date_trunc('month', now() at time zone 'UTC') - interval '${monthsAgo} months' + interval '${day - 1} days' + interval '12 hours') at time zone 'UTC')`;
// Monday of the current UTC ISO week, then `weeksAgo` weeks and `day` days (0=Monday) at noon UTC.
const weekNoonUtc = (weeksAgo, day = 0) =>
  `((date_trunc('week', now() at time zone 'UTC') - interval '${weeksAgo} weeks' + interval '${day} days' + interval '12 hours') at time zone 'UTC')`;
const justNow = `(now() - interval '1 minute')`;
const ms = (ts) => `(extract(epoch from ${ts}) * 1000)::bigint`;
const pend = (rows) =>
  `jsonb_build_array(${rows
    .map((r) => `jsonb_build_object('clientSetId','${r.id}','startedAt',${ms(r.at)},'countedReps',${r.reps}${r.tz ? `,'timeZone','${r.tz}'` : ''})`)
    .join(',')})`;
const call = (u, sql) => `${as(u)} ${sql} reset role;`;
const v2 = (u, rows, alias = 'doc') => call(u, `select my_progress_v2(${rows ? pend(rows) : `'[]'::jsonb`}) as ${alias};`);
const docIn = (r, alias = 'doc') => {
  const raw = rs(r, alias)[0][alias];
  return typeof raw === 'string' ? JSON.parse(raw) : raw;
};
const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));
const celebrationOf = (r) => {
  const raw = rs(r, 'celebration')[0].celebration;
  return typeof raw === 'string' ? JSON.parse(raw) : raw;
};
const celebrate = (u, id, rows) => call(u, `select my_set_celebration('${id}', ${pend(rows)}) as celebration;`);
const startOn = (u, daysAgo) => `update goal_enrollments set started_on = (now() at time zone 'UTC')::date - ${daysAgo} where user_id='${u}' and ended_on is null;`;
const paMonday = (isoDate) => {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d;
};
const paAddDays = (d, n) => new Date(d.getTime() + n * 86400000).toISOString().slice(0, 10);

steps.push(
  ['pa: setup users', `insert into auth.users values ('${U1}'),('${U2}'),('${U3}'),('${U4}'),('${U5}'),('${U6}'),('${U7}'),('${U8}');
    ${as(U1)} insert into profiles(id, username, time_zone) values ('${U1}', 'pa_one', 'UTC'); select enroll_goal('{"customDailyReps":10}'); reset role;
    ${as(U2)} insert into profiles(id, username, time_zone) values ('${U2}', 'pa_two', 'Asia/Tokyo'); reset role;
    ${as(U3)} insert into profiles(id, username, time_zone) values ('${U3}', 'pa_three', 'UTC'); reset role;
    ${as(U4)} insert into profiles(id, username, time_zone) values ('${U4}', 'pa_four', 'UTC'); select enroll_goal('{"customDailyReps":20}'); reset role;
    ${as(U5)} insert into profiles(id, username, time_zone) values ('${U5}', 'pa_five', 'UTC'); select enroll_goal('{"programId":"first_20"}'); reset role;
    ${as(U6)} insert into profiles(id, username, time_zone) values ('${U6}', 'pa_six', 'UTC'); reset role;
    ${as(U7)} insert into profiles(id, username, time_zone) values ('${U7}', 'pa_seven', 'UTC'); select enroll_goal('{"customDailyReps":10}'); reset role;
    ${as(U8)} insert into profiles(id, username, time_zone) values ('${U8}', 'pa_eight', 'UTC'); reset role;
    ${startOn(U1, 6)} ${startOn(U7, 6)}
    update goal_enrollments set started_on = (now() at time zone 'UTC')::date - 60 where user_id='${U4}';
    ${as(U4)} select enroll_goal('{"programId":"first_20"}'); reset role;
    update goal_enrollments set ended_on = (now() at time zone 'UTC')::date - 40 where user_id='${U4}' and program_id is null;
    update goal_enrollments set started_on = (now() at time zone 'UTC')::date - 40 where user_id='${U4}' and program_id = 'first_20';`],
  ['pa: anon cannot call my_progress_v2 (expect ERR)', `set role anon; select my_progress_v2('[]'::jsonb); reset role;`],
  ['pa: anon cannot call my_set_celebration (expect ERR)', `set role anon; select my_set_celebration('x', '[]'::jsonb); reset role;`],
  ['pa: an account with no username cannot call my_progress_v2 (expect ERR)', `insert into auth.users values ('68686868-6868-4686-8686-686868686868'); ${as('68686868-6868-4686-8686-686868686868')} select my_progress_v2('[]'::jsonb); reset role;`],
  ['pa: more than 200 pending sets is refused (expect ERR)', call(U3, `select my_progress_v2((select jsonb_agg(jsonb_build_object('clientSetId', 'bulk-' || g, 'startedAt', 1767225600000, 'countedReps', 1)) from generate_series(1, 201) g));`)],

  // The old RPC and the new one agree when nothing is pending, so builds that already shipped stay right.
  ['pa: setup stored sets for U1', `${as(U1)} select submit_set(${q(rec('pa1-a', 12, 1500, [0.15], { start: Date.now() - 2 * 86400000 }))}) is not null; select submit_set(${q(rec('pa1-b', 14, 1500, [0.15], { start: Date.now() - 86400000 }))}) is not null; reset role;`],
  ['pa: my_progress and my_progress_v2 agree on the shared numbers when nothing is pending', `${as(U1)} select my_progress() as old_doc, my_progress_v2() as new_doc; reset role;`],
  ['pa: my_progress still carries the chart and set lists older builds read', `${as(U1)} select my_progress() as old_doc, my_progress_v2() as new_doc; reset role;`],

  // Pending sets are folded in and nothing is written.
  ['pa: a pending set adds to today and the set counts, not to lifetime', v2(U1, [{ id: 'pend-1', at: justNow, reps: 7 }])],
  ['pa: pending sets that are not valid are ignored', call(U1, `select my_progress_v2(jsonb_build_array(
      jsonb_build_object('clientSetId','bad-neg','startedAt',${ms(justNow)},'countedReps',-3),
      jsonb_build_object('clientSetId','bad-frac','startedAt',${ms(justNow)},'countedReps',2.5),
      jsonb_build_object('clientSetId','bad-text','startedAt',${ms(justNow)},'countedReps','9'),
      jsonb_build_object('startedAt',${ms(justNow)},'countedReps',4),
      jsonb_build_object('clientSetId','bad-time','startedAt','soon','countedReps',4),
      jsonb_build_object('clientSetId','bad-huge','startedAt',${ms(justNow)},'countedReps',100001),
      to_jsonb('not an object'::text),
      jsonb_build_object('clientSetId','good-1','startedAt',${ms(justNow)},'countedReps',3),
      jsonb_build_object('clientSetId','good-1','startedAt',${ms(justNow)},'countedReps',99)
    )) as doc;`)],
  ['pa: a pending set the server already stores is not counted twice', v2(U1, [{ id: 'pa1-a', at: justNow, reps: 50 }])],
  ['pa: a pending set the user deleted is ignored', `${as(U1)} select delete_set('pa-deleted'); select my_progress_v2(${pend([{ id: 'pa-deleted', at: justNow, reps: 25 }])}) as doc; reset role;`],
  ['pa: asking with pending sets writes nothing', `select count(*)::int as sets, (select count(*)::int from deleted_sets where user_id='${U1}') as tombstones from sets where user_id='${U1}';`],
  ['pa: an unknown time zone on a pending set falls back to the profile zone', v2(U2, [{ id: 'tz-bad', at: justNow, reps: 5, tz: 'Not/AZone' }])],

  // Streaks.
  ['pa: a pending set today extends the streak and sets goalMet', call(U1, `
      select my_progress_v2() as before_doc;
      select my_progress_v2(${pend([{ id: 'streak-today', at: justNow, reps: 10 }])}) as doc;`)],
  ['pa: a missed day breaks the streak and the next day starts again', call(U1, `
      select my_progress_v2(${pend([
        { id: 'gap-5', at: noonUtc(5), reps: 10 },
        { id: 'gap-4', at: noonUtc(4), reps: 10 },
        { id: 'gap-2', at: noonUtc(2), reps: 10 },
        { id: 'gap-1', at: noonUtc(1), reps: 10 },
      ])}) as doc;`)],

  // Late sets.
  ['pa: a pending set older than the backfill window counts in records but not in the streak or lifetime', call(U1, `
      select my_progress_v2(${pend([{ id: 'late-old', at: noonUtc(70), reps: 40 }, { id: 'late-ok', at: noonUtc(3), reps: 10 }])}) as doc;
      select my_progress_v2(${pend([{ id: 'late-old', at: noonUtc(70), reps: 40 }])}) as late_only;`)],
  ['pa: a pending set dated in the future counts today but not in the streak or lifetime', call(U1, `select my_progress_v2(${pend([{ id: 'future-1', at: `least(now() + interval '3 hours', date_trunc('day', now()) + interval '1 day' - interval '1 second')`, reps: 10 }])}) as doc;`)],

  // Time zones.
  ['pa: each pending set lands on its own local date', call(U2, `
      select my_progress_v2(${pend([{ id: 'zone-la', at: justNow, reps: 5, tz: 'America/Los_Angeles' }])}) as la_doc;
      select my_progress_v2(${pend([{ id: 'zone-home', at: justNow, reps: 5 }])}) as home_doc;
      select ((${justNow}) at time zone 'America/Los_Angeles')::date::text as la_date, ((${justNow}) at time zone 'Asia/Tokyo')::date::text as tokyo_date;`)],

  // Milestones.
  ['pa: pending reps never move the next milestone or the badges', call(U3, `
      select my_progress_v2() as empty_doc;
      select my_progress_v2(${pend([{ id: 'ms-1', at: noonUtc(3), reps: 600 }, { id: 'ms-2', at: noonUtc(2), reps: 600 }])}) as mid_doc;
      select my_progress_v2(${pend([{ id: 'ms-3', at: noonUtc(2), reps: 100000 }])}) as top_doc;`)],
  ['pa: setup six stored sets (1,020 reps) for U8', `${as(U8)} ${[6, 5, 4, 3, 2, 1].map((d) => `select submit_set(${q(rec(`pa8-${7 - d}`, 170, 1500, [0.15], { start: Date.now() - d * 86400000 }))}) is not null;`).join(' ')} reset role;`],
  ['pa: stored reps decide the milestone, pending reps do not move it', call(U8, `
      select my_progress_v2() as stored_doc;
      select my_progress_v2(${pend([{ id: 'ms-p', at: justNow, reps: 9000 }])}) as with_pending_doc;`)],
  // Lifetime is the chart's number: stored sets only, whatever is waiting to upload.
  ['pa: lifetime equals the chart total, with and without pending sets', call(U1, `
      select (my_rep_totals('year')->>'total')::int as year_total,
             coalesce((select sum(counted_reps) from public.daily_totals where local_date < date_trunc('year', (now() at time zone 'UTC'))::date), 0)::int as earlier,
             (my_progress()->>'lifetimeReps')::int as legacy,
             (my_progress_v2()->>'lifetimeReps')::int as plain,
             (my_progress_v2(${pend([{ id: 'eq-1', at: justNow, reps: 500 }, { id: 'eq-2', at: noonUtc(3), reps: 40 }])})->>'lifetimeReps')::int as pending,
             (my_progress_v2(${pend([{ id: 'eq-1', at: justNow, reps: 500 }])})->>'todayReps')::int as today_with_pending;`)],

  // Week strip.
  ['pa: the week strip shows reps, goals for days to come, and how each day stands', call(U1, `
      select my_progress_v2(${pend([
        { id: 'wk-today', at: justNow, reps: 4 },
      ])}) as partial_doc;
      select my_progress_v2(${pend([{ id: 'wk-done', at: justNow, reps: 10 }])}) as done_doc;`)],
  ['pa: the week strip marks the rest day of a program', v2(U4)],
  ['pa: goal_on agrees with goal_for_date on every day the view covers', `select set_config('request.jwt.claim.sub','${U4}',false);
      select count(*)::int as days,
             count(*) filter (where not exists (select 1 from private.goal_on(g.local_date) t where t.target_reps = g.target_reps and t.rest = g.rest))::int as mismatches
        from goal_for_date g where g.user_id = '${U4}';
      select set_config('request.jwt.claim.sub','',false);`],

  // Recent sets.
  ['pa: recent sets are the three newest, and exactly the record set is marked best', call(U3, `
      select my_progress_v2(${pend([
        { id: 'rc-old', at: noonUtc(9), reps: 30 },
        { id: 'rc-a', at: noonUtc(3), reps: 12 },
        { id: 'rc-b', at: noonUtc(2), reps: 12 },
        { id: 'rc-new', at: justNow, reps: 8 },
      ])}) as doc;
      select my_progress_v2(${pend([
        { id: 'rc-a', at: noonUtc(3), reps: 12 },
        { id: 'rc-b', at: noonUtc(2), reps: 12 },
        { id: 'rc-new', at: justNow, reps: 8 },
      ])}) as tie_doc;`)],

  // Celebration.
  ['pa: celebration: a missing set earns nothing', celebrate(U3, 'nope', [{ id: 'c-x', at: justNow, reps: 5 }])],
  ['pa: celebration: the first set', celebrate(U3, 'c-first', [{ id: 'c-first', at: justNow, reps: 5 }])],
  ['pa: celebration: a first set with no reps earns nothing', celebrate(U3, 'c-zero', [{ id: 'c-zero', at: justNow, reps: 0 }])],
  ['pa: celebration: a stored set that crossed 1,000 beats a new best set', celebrate(U8, 'pa8-6', [])],
  ['pa: celebration: a pending set cannot be a milestone', celebrate(U8, 'c-pend', [{ id: 'c-pend', at: justNow, reps: 9000 }])],
  ['pa: celebration: a longer set is a new best set', celebrate(U3, 'c-best', [{ id: 'c-b1', at: noonUtc(3), reps: 10 }, { id: 'c-best', at: justNow, reps: 14 }])],
  ['pa: celebration: a set that adds up to a best day', celebrate(U3, 'c-day', [{ id: 'c-d0', at: noonUtc(3), reps: 20 }, { id: 'c-d1', at: noonUtc(1), reps: 15 }, { id: 'c-day', at: `(${noonUtc(1)} + interval '1 hour')`, reps: 15 }])],
  ['pa: celebration: a set that adds up to a best week', celebrate(U3, 'c-week', [
    // A big month far back keeps month totals from being the record, so the week is.
    { id: 'big-1', at: monthNoonUtc(9, 1), reps: 10 }, { id: 'big-2', at: monthNoonUtc(9, 8), reps: 10 }, { id: 'big-3', at: monthNoonUtc(9, 15), reps: 10 }, { id: 'big-4', at: monthNoonUtc(9, 22), reps: 10 }, { id: 'big-5', at: monthNoonUtc(9, 28), reps: 10 },
    // ISO weeks (Monday start), not "N days ago", so four consecutive days cannot split across a week boundary.
    { id: 'w2-1', at: weekNoonUtc(17, 0), reps: 10 }, { id: 'w2-2', at: weekNoonUtc(17, 1), reps: 10 }, { id: 'w2-3', at: weekNoonUtc(17, 2), reps: 10 },
    { id: 'w1-1', at: weekNoonUtc(9, 0), reps: 10 }, { id: 'w1-2', at: weekNoonUtc(9, 1), reps: 10 }, { id: 'w1-3', at: weekNoonUtc(9, 2), reps: 10 }, { id: 'c-week', at: weekNoonUtc(9, 3), reps: 10 },
  ])],
  ['pa: celebration: a set that adds up to a best month', celebrate(U3, 'c-month', [
    { id: 'm2-1', at: monthNoonUtc(3, 1), reps: 10 }, { id: 'm2-2', at: monthNoonUtc(3, 10), reps: 10 }, { id: 'm2-3', at: monthNoonUtc(3, 19), reps: 10 },
    { id: 'm1-1', at: monthNoonUtc(2, 1), reps: 10 }, { id: 'm1-2', at: monthNoonUtc(2, 10), reps: 10 }, { id: 'm1-3', at: monthNoonUtc(2, 19), reps: 10 }, { id: 'c-month', at: monthNoonUtc(2, 28), reps: 10 },
  ])],
  ['pa: celebration: a set that adds a day to the longest streak', call(U7, `select my_set_celebration('c-streak', ${pend([
    { id: 's4', at: noonUtc(4), reps: 10 }, { id: 's3', at: noonUtc(3), reps: 10 }, { id: 's2', at: noonUtc(2), reps: 10 }, { id: 'c-streak', at: noonUtc(1), reps: 10 },
  ])}) as celebration;`)],
  ['pa: celebration: finishing today goal on a set that breaks no record', celebrate(U7, 'c-goal', [{ id: 'g-old', at: noonUtc(100), reps: 200 }, { id: 'g-6', at: noonUtc(6), reps: 10 }, { id: 'g-5', at: noonUtc(5), reps: 10 }, { id: 'g-4', at: noonUtc(4), reps: 10 }, { id: 'g-a', at: `(${justNow} - interval '2 minutes')`, reps: 4 }, { id: 'c-goal', at: justNow, reps: 6 }])],
  ['pa: celebration: a set that reaches the program marker without finishing the goal', call(U5, `select my_set_celebration('c-marker', ${pend([
    { id: 'k-old', at: noonUtc(100), reps: 200 }, { id: 'c-marker', at: justNow, reps: 5 },
  ])}) as celebration, g.rest, g.set_marker as marker from private.goal_on((now() at time zone 'UTC')::date) g;`)],
  ['pa: celebration: a small set after a bigger day earns nothing', celebrate(U3, 'c-none', [
    // Last month, not "5 days ago": 5 days ago falls in this ISO week from Saturday onward, and the two days would add up to a best week.
    { id: 'n-old', at: monthNoonUtc(1, 15), reps: 30 }, { id: 'c-none', at: justNow, reps: 5 },
  ])],
  ['pa: celebration: a set the server already stores', `${as(U6)} select submit_set(${q(rec('pa6-set', 12, 1500, [0.15]))}) is not null; select my_set_celebration('pa6-set', '[]'::jsonb) as celebration; reset role;`],
);

Object.assign(checks, {
  'pa: my_progress and my_progress_v2 agree on the shared numbers when nothing is pending': (r) => {
    const o = docIn(r, 'old_doc'), n = docIn(r, 'new_doc');
    ok(o.lifetimeReps === 26 && n.lifetimeReps === 26, JSON.stringify([o.lifetimeReps, n.lifetimeReps]));
    for (const key of ['today', 'timeZone', 'todayReps', 'target', 'rest', 'goalMet', 'usual', 'delta', 'currentStreak', 'longestStreak', 'lifetimeReps', 'badges', 'records', 'program', 'enrollments']) {
      ok(JSON.stringify(o[key]) === JSON.stringify(n[key]), `${key} differs: ${JSON.stringify(o[key])} vs ${JSON.stringify(n[key])}`);
    }
    ok(n.setCount === 2, JSON.stringify(n.setCount));
  },
  'pa: my_progress still carries the chart and set lists older builds read': (r) => {
    const o = docIn(r, 'old_doc'), n = docIn(r, 'new_doc');
    ok(o.charts.day.length === 14 && o.charts.week.length === 12 && o.charts.month.length === 12, 'old charts are missing');
    ok(o.sets.length === 2 && o.sets.every((s) => typeof s.clientSetId === 'string' && s.countedReps === 12 || s.countedReps === 14), JSON.stringify(o.sets));
    ok(!('charts' in n) && !('sets' in n), 'the new document should not carry the chart or the full set list');
  },
  'pa: a pending set adds to today and the set counts, not to lifetime': (r) => {
    const d = docIn(r);
    ok(d.lifetimeReps === 26 && d.setCount === 3, JSON.stringify([d.lifetimeReps, d.setCount]));
    ok(d.todayReps === 7 && d.todaySetCount === 1, JSON.stringify([d.todayReps, d.todaySetCount]));
    ok(d.recentSets[0].clientSetId === 'pend-1' && d.recentSets[0].reps === 7, JSON.stringify(d.recentSets));
    ok(!('pend-1' in d.setCounts) && d.setCounts['pa1-a'] === 12, JSON.stringify(d.setCounts));
  },
  'pa: pending sets that are not valid are ignored': (r) => {
    const d = docIn(r);
    ok(d.lifetimeReps === 26 && d.setCount === 3, JSON.stringify([d.lifetimeReps, d.setCount]));
    ok(d.todayReps === 3, JSON.stringify(d.todayReps));
  },
  'pa: a pending set the server already stores is not counted twice': (r) => {
    const d = docIn(r);
    ok(d.lifetimeReps === 26 && d.setCount === 2, JSON.stringify([d.lifetimeReps, d.setCount]));
  },
  'pa: a pending set the user deleted is ignored': (r) => {
    const d = docIn(r);
    ok(d.lifetimeReps === 26 && d.setCount === 2, JSON.stringify([d.lifetimeReps, d.setCount]));
  },
  'pa: asking with pending sets writes nothing': (r) => ok(r[0][0].sets === 2 && r[0][0].tombstones === 1, JSON.stringify(r)),
  'pa: an unknown time zone on a pending set falls back to the profile zone': (r) => {
    const d = docIn(r);
    ok(d.timeZone === 'Asia/Tokyo' && d.todayReps === 5 && d.records.bestSet.date === d.today, JSON.stringify(d));
  },
  'pa: a pending set today extends the streak and sets goalMet': (r) => {
    const b = docIn(r, 'before_doc'), d = docIn(r);
    // Two stored sets of 12 and 14 on the last two days meet the 10-a-day goal both days.
    ok(b.currentStreak === 2 && b.goalMet === false && b.todayReps === 0, JSON.stringify(b));
    ok(d.currentStreak === 3 && d.longestStreak === 3 && d.goalMet === true && d.todayReps === 10, JSON.stringify(d));
  },
  'pa: a missed day breaks the streak and the next day starts again': (r) => {
    const d = docIn(r);
    // Stored sets already cover days 2 and 1 ago (12 and 14), so the pending 2 and 1 days ago add to them.
    // Day 3 has nothing, which breaks the run: days 5-4 make 2, then days 2-1 make a current run of 2.
    ok(d.currentStreak === 2 && d.longestStreak === 2, JSON.stringify([d.currentStreak, d.longestStreak]));
  },
  'pa: a pending set older than the backfill window counts in records but not in the streak or lifetime': (r) => {
    const d = docIn(r), l = docIn(r, 'late_only');
    ok(d.lifetimeReps === 26 && d.lateSetIds.length === 1 && d.lateSetIds[0] === 'late-old', JSON.stringify([d.lifetimeReps, d.lateSetIds]));
    ok(l.lifetimeReps === 26 && l.longestStreak === 2 && l.records.bestSet.reps === 40, JSON.stringify([l.lifetimeReps, l.longestStreak, l.records.bestSet]));
  },
  'pa: a pending set dated in the future counts today but not in the streak or lifetime': (r) => {
    const d = docIn(r);
    ok(d.lifetimeReps === 26 && d.lateSetIds.includes('future-1') && d.todayReps === 10 && d.currentStreak === 2, JSON.stringify(d));
  },
  'pa: each pending set lands on its own local date': (r) => {
    const la = docIn(r, 'la_doc'), home = docIn(r, 'home_doc');
    const dates = rs(r, 'la_date')[0];
    ok(la.records.bestSet.date === dates.la_date, JSON.stringify([la.records.bestSet, dates]));
    ok(home.records.bestSet.date === dates.tokyo_date && home.today === dates.tokyo_date, JSON.stringify([home.records.bestSet, dates]));
    ok(la.newestSetAway === true && home.newestSetAway === false, JSON.stringify([la.newestSetAway, home.newestSetAway]));
  },
  'pa: stored reps decide the milestone, pending reps do not move it': (r) => {
    const a = docIn(r, 'stored_doc'), b = docIn(r, 'with_pending_doc');
    ok(a.lifetimeReps === 1020 && a.badges[0].earnedOn !== null && canon(a.nextMilestone) === canon({ current: 1020, target: 10000, earnedAny: true }), JSON.stringify([a.lifetimeReps, a.nextMilestone]));
    ok(canon([b.lifetimeReps, b.badges, b.nextMilestone]) === canon([a.lifetimeReps, a.badges, a.nextMilestone]), JSON.stringify([b.lifetimeReps, b.nextMilestone]));
    ok(b.todayReps === a.todayReps + 9000, JSON.stringify([a.todayReps, b.todayReps]));
  },
  'pa: lifetime equals the chart total, with and without pending sets': (r) => {
    const t = rs(r, 'year_total')[0];
    const sum = Number(t.year_total) + Number(t.earlier);
    ok(sum === 26 && Number(t.legacy) === sum && Number(t.plain) === sum && Number(t.pending) === sum, JSON.stringify(t));
    ok(Number(t.today_with_pending) >= 500, JSON.stringify(t));
  },
  'pa: pending reps never move the next milestone or the badges': (r) => {
    const e = docIn(r, 'empty_doc'), m = docIn(r, 'mid_doc'), t = docIn(r, 'top_doc');
    ok(e.nextTarget === null && e.newestSetAway === false, JSON.stringify([e.nextTarget, e.newestSetAway]));
    ok(canon(e.nextMilestone) === canon({ current: 0, target: 1000, earnedAny: false }), JSON.stringify(e.nextMilestone));
    // U3 has no stored sets, so 1,200 or 100,000 reps waiting to upload move nothing.
    ok(m.lifetimeReps === 0 && canon(m.nextMilestone) === canon({ current: 0, target: 1000, earnedAny: false }), JSON.stringify(m.nextMilestone));
    ok(m.badges.every((x) => x.earnedOn === null) && m.badges[0].remaining === 1000, JSON.stringify(m.badges));
    ok(t.lifetimeReps === 0 && t.badges.every((x) => x.earnedOn === null) && t.records.bestSet.reps === 100000, JSON.stringify([t.lifetimeReps, t.records.bestSet]));
  },
  'pa: the week strip shows reps, goals for days to come, and how each day stands': (r) => {
    const p = docIn(r, 'partial_doc'), d = docIn(r, 'done_doc');
    const monday = paMonday(p.today);
    ok(p.nextTarget === 10, JSON.stringify(p.nextTarget));
    ok(p.weekStrip.length === 7, JSON.stringify(p.weekStrip));
    p.weekStrip.forEach((day, i) => {
      const date = paAddDays(monday, i);
      ok(isoDate(day.date) === date, `day ${i}: ${day.date} vs ${date}`);
      ok(day.isToday === (date === p.today), `isToday on ${date}`);
      const started = date >= paAddDays(new Date(`${p.today}T00:00:00Z`), -6);
      ok(day.target === (started ? 10 : null), `target on ${date}: ${JSON.stringify(day)}`);
      if (date === p.today) ok(day.reps === 4 && day.state === 'partial', JSON.stringify(day));
      else if (date > p.today) ok(day.state === 'empty' && day.reps === 0, JSON.stringify(day));
    });
    const doneToday = d.weekStrip.find((x) => x.isToday);
    ok(doneToday.state === 'done' && doneToday.reps === 10, JSON.stringify(doneToday));
    // Stored sets of 12 and 14 were on the last two days: those days are done when they fall in this week.
    for (const [back, reps] of [[1, 14], [2, 12]]) {
      const date = paAddDays(new Date(`${p.today}T00:00:00Z`), -back);
      const day = d.weekStrip.find((x) => isoDate(x.date) === date);
      if (day) ok(day.state === 'done' && day.reps === reps, JSON.stringify(day));
    }
  },
  'pa: the week strip marks the rest day of a program': (r) => {
    const d = docIn(r, 'doc');
    const sunday = d.weekStrip[6];
    ok(sunday.state === 'rest' && sunday.target === 0 && d.nextTarget === 25, JSON.stringify([sunday, d.nextTarget]));
    ok(d.weekStrip.slice(0, 6).every((x) => x.target === 25), JSON.stringify(d.weekStrip));
  },
  'pa: goal_on agrees with goal_for_date on every day the view covers': (r) => {
    const row = rs(r, 'days')[0];
    ok(row.days > 40 && row.mismatches === 0, JSON.stringify(row));
  },
  'pa: recent sets are the three newest, and exactly the record set is marked best': (r) => {
    const d = docIn(r), t = docIn(r, 'tie_doc');
    ok(d.recentSets.map((x) => x.clientSetId).join() === 'rc-new,rc-b,rc-a', JSON.stringify(d.recentSets));
    ok(d.recentSets.every((x) => x.isBest === false) && d.records.bestSet.reps === 30, JSON.stringify(d.recentSets));
    // With no 30 left, 12 is the best: the tie goes to the earlier date, so only rc-a is marked.
    ok(t.recentSets.map((x) => `${x.clientSetId}:${x.isBest}`).join() === 'rc-new:false,rc-b:false,rc-a:true', JSON.stringify(t.recentSets));
  },
  'pa: celebration: a missing set earns nothing': (r) => ok(celebrationOf(r) === null, JSON.stringify(r)),
  'pa: celebration: the first set': (r) => ok(canon(celebrationOf(r)) === canon({ kind: 'first_set' }), JSON.stringify(celebrationOf(r))),
  'pa: celebration: a first set with no reps earns nothing': (r) => ok(celebrationOf(r) === null, JSON.stringify(celebrationOf(r))),
  'pa: celebration: a stored set that crossed 1,000 beats a new best set': (r) => ok(canon(celebrationOf(r)) === canon({ kind: 'milestone', value: 1000 }), JSON.stringify(celebrationOf(r))),
  'pa: celebration: a pending set cannot be a milestone': (r) => ok(celebrationOf(r)?.kind === 'best_set' && celebrationOf(r).value === 9000, JSON.stringify(celebrationOf(r))),
  'pa: celebration: a longer set is a new best set': (r) => ok(canon(celebrationOf(r)) === canon({ kind: 'best_set', value: 14 }), JSON.stringify(celebrationOf(r))),
  'pa: celebration: a set that adds up to a best day': (r) => ok(canon(celebrationOf(r)) === canon({ kind: 'best_day', value: 30 }), JSON.stringify(celebrationOf(r))),
  'pa: celebration: a set that adds up to a best week': (r) => ok(canon(celebrationOf(r)) === canon({ kind: 'best_week', value: 40 }), JSON.stringify(celebrationOf(r))),
  'pa: celebration: a set that adds up to a best month': (r) => ok(canon(celebrationOf(r)) === canon({ kind: 'best_month', value: 40 }), JSON.stringify(celebrationOf(r))),
  'pa: celebration: a set that adds a day to the longest streak': (r) => {
    const c = celebrationOf(r);
    ok(c.kind === 'longest_streak' && c.value === 4, JSON.stringify(c));
  },
  'pa: celebration: finishing today goal on a set that breaks no record': (r) => ok(canon(celebrationOf(r)) === canon({ kind: 'goal_met', value: 10 }), JSON.stringify(celebrationOf(r))),
  'pa: celebration: a set that reaches the program marker without finishing the goal': (r) => {
    const row = rs(r, 'celebration')[0];
    const c = typeof row.celebration === 'string' ? JSON.parse(row.celebration) : row.celebration;
    // First 20 rests on Sunday, so there is no set marker that day.
    if (row.rest === true) ok(c === null, JSON.stringify(row));
    else ok(canon(c) === canon({ kind: 'set_marker', value: 5 }) && Number(row.marker) === 5, JSON.stringify(row));
  },
  'pa: celebration: a small set after a bigger day earns nothing': (r) => ok(celebrationOf(r) === null, JSON.stringify(celebrationOf(r))),
  'pa: celebration: a set the server already stores': (r) => ok(canon(celebrationOf(r)) === canon({ kind: 'first_set' }), JSON.stringify(celebrationOf(r))),
});

// #171 / RFC 0013: the outbox. submit_sets answers each set, never raises for a bad one, and stores why.
const OA = 'd0b0a001-0000-4000-8000-000000000001', OB = 'd0b0a002-0000-4000-8000-000000000002', OC = 'd0b0a003-0000-4000-8000-000000000003';
const OCH = 'd0b0a004-0000-4000-8000-000000000004', OCL = 'd0b0a005-0000-4000-8000-000000000005';
const ob = (u, entries) => call(u, `select submit_sets(${q(entries)}) as res;`);
const svc = (entries) => `select set_config('request.jwt.claim.sub','',false); set role service_role; select submit_sets(${q(entries)}) as res; reset role;`;
const resOf = (r) => {
  const raw = rs(r, 'res')[0].res;
  return typeof raw === 'string' ? JSON.parse(raw) : raw;
};
const statuses = (r) => resOf(r).map((x) => `${x.id}:${x.status}${x.reasonCode ? `:${x.reasonCode}` : ''}`).join();
const withQueue = (set, queuedAt, attempts) => ({ ...set, queuedAt, attempts });
const longSet = () => ({ ...rec('ob-long', 3, 1500, [0.2]), endedAt: Date.now() + 3 * 3600_000 });
steps.push(
  ['outbox: setup users and a challenge only OA is in', `insert into auth.users values ('${OA}'),('${OB}'),('${OC}');
    ${as(OA)} insert into profiles(id,username) values ('${OA}','outbox_a'); reset role;
    ${as(OB)} insert into profiles(id,username) values ('${OB}','outbox_b'); reset role;
    ${as(OC)} insert into profiles(id,username) values ('${OC}','outbox_c'); reset role;
    insert into challenges(id,created_by,mode,kind,metric,invite_expires_at,ends_at) values ('${OCH}','${OA}','async','best_set','rep_count',now()+interval '1 day',now()+interval '1 day');
    insert into challenges(id,created_by,mode,kind,metric,invite_expires_at,ends_at) values ('${OCL}','${OA}','async','best_set','rep_count',now()+interval '1 day',now()+interval '1 day');
    select count(*)::int as n from profiles where id in ('${OA}','${OB}','${OC}');`],
  ['outbox: a new set is accepted and keeps how long it waited and how many tries it took', `${as(OA)} select submit_sets(${q([withQueue(rec('ob-1', 5, 900, [0.2]), Date.now() - 120000, 3)])}) as res; reset role;
    select s.queued_at is not null as stamped, s.upload_attempts, (s.received_at - s.queued_at) > interval '1 minute' as waited, (select count(*)::int from reps where set_id = s.id) as reps from sets s where s.user_id = '${OA}' and s.client_set_id = 'ob-1';`],
  ['outbox: the same set sent again is a duplicate and adds nothing', `${as(OA)} select submit_sets(${q([withQueue(rec('ob-1', 5, 900, [0.2]), Date.now(), 9)])}) as res; reset role;
    select count(*)::int as n, max(upload_attempts) as tries from sets where user_id = '${OA}' and client_set_id = 'ob-1';`],
  ['outbox: one bad set does not undo the others', `${as(OA)} select submit_sets(${q([
      longSet(),
      rec('ob-2', 4, 900, [0.2]),
      { ...rec('ob-empty', 1, 900, [0.2]), reps: [] },
      { ...rec('ob-backwards', 3, 900, [0.2]), endedAt: 1000, startedAt: 2000 },
      { ...rec('ob-garbage', 3, 900, [0.2]), startedAt: 'yesterday' },
      { ...rec('ob-range', 3, 900, [0.2]), calibratedTopDistance: 9 },
      { ...rec('ob-nodevice', 3, 900, [0.2]), deviceId: '99999999-9999-4999-8999-999999999999' },
      { reps: [] },
    ])}) as res; reset role;
    select client_set_id, reason_code from set_rejections where user_id = '${OA}' order by client_set_id;
    select client_set_id from sets where user_id = '${OA}' order by client_set_id;`],
  ['outbox: a rejection stores the reason, the plain message and what the set looked like', `select reason_code, message, rep_count, app_version, started_at is not null as has_start from set_rejections where user_id = '${OA}' and client_set_id = 'ob-long';`],
  ['outbox: refusing the same set again updates its row, not a second one', `${ob(OA, [longSet()])}
    select count(*)::int as n from set_rejections where user_id = '${OA}' and client_set_id = 'ob-long';`],
  ['outbox: a refused set that is later accepted loses its rejection', `${ob(OA, [rec('ob-long', 3, 900, [0.2])])}
    select (select count(*)::int from set_rejections where user_id = '${OA}' and client_set_id = 'ob-long') as rejections,
           (select count(*)::int from sets where user_id = '${OA}' and client_set_id = 'ob-long') as stored;`],
  ['outbox: a set the person deleted answers deleted and is not stored again', `${as(OA)} select delete_set('ob-1'); select submit_sets(${q([rec('ob-1', 5, 900, [0.2])])}) as res; reset role;
    select count(*)::int as n from sets where user_id = '${OA}' and client_set_id = 'ob-1';`],
  ['outbox: an old build payload without queue data is accepted with no wait recorded', `${ob(OB, [rec('ob-old', 3, 900, [0.2])])}
    select queued_at, upload_attempts from sets where user_id = '${OB}' and client_set_id = 'ob-old';`],
  ['outbox: submit_set still works the old way for installed builds', `${as(OB)} select submit_set(${q(rec('ob-legacy', 3, 900, [0.2]))}) is not null as stored; reset role;`],
  ['outbox: a challenge attempt through the service role is accepted, with no reps allowed', `${svc([{ ...rec('ob-ch-1', 5, 1400, [0.14]), challengeId: OCH, userId: OA }])}`],
  ['outbox: a second attempt in a one-attempt challenge is rejected with its reason', `${svc([{ ...rec('ob-ch-2', 5, 1400, [0.14]), challengeId: OCH, userId: OA }])}
    select reason_code, challenge_id = '${OCH}' as for_challenge from set_rejections where user_id = '${OA}' and client_set_id = 'ob-ch-2';`],
  ['outbox: someone outside the challenge is rejected', `${svc([{ ...rec('ob-ch-3', 5, 1400, [0.14]), challengeId: OCH, userId: OC }])}`],
  ['outbox: a closed challenge is rejected as closed', `update challenges set status = 'cancelled', finished_at = now() where id = '${OCL}';
    ${svc([{ ...rec('ob-ch-4', 5, 1400, [0.14]), challengeId: OCL, userId: OA }])}`],
  ['outbox: a challenge attempt sent straight to the database is refused with a reason', `${ob(OA, [{ ...rec('ob-ch-5', 5, 1400, [0.14]), challengeId: OCH }])}`],
  ['outbox: a challenge attempt with no reps still uses the attempt', `${svc([{ ...rec('ob-ch-6', 1, 1400, [0.14]), reps: [], challengeId: OCH, userId: OB }])}`],
  ['outbox: signed out cannot send (expect ERR)', `set role anon; select submit_sets(${q([rec('ob-anon', 3, 900, [0.2])])}); reset role;`],
  ['outbox: no sign-in claim cannot send, and keeps the answer an error not a rejection (expect ERR)', `set role authenticated; select set_config('request.jwt.claim.sub','',false); select submit_sets(${q([rec('ob-nosub', 3, 900, [0.2])])}); reset role;`],
  ['outbox: more than 20 sets in one call is refused (expect ERR)', `${as(OA)} select submit_sets(${q(Array.from({ length: 21 }, (_, i) => rec(`ob-many-${i}`, 2, 900, [0.2])))}); reset role;`],
  ['outbox: a call that is not a list is refused (expect ERR)', `${as(OA)} select submit_sets('{"id":"x"}'::jsonb); reset role;`],
  ['outbox: a person sees only their own rejections', `${as(OA)} select client_set_id, reason_code from my_set_rejections(); reset role;
    ${as(OB)} select client_set_id as theirs from my_set_rejections(); select count(*)::int as direct from set_rejections; reset role;`],
  ['outbox: a person cannot write a rejection or change its reason (expect ERR)', `${as(OB)} insert into set_rejections(user_id, client_set_id, reason_code, message) values ('${OB}', 'forged', 'other', 'x'); reset role;`],
  ['outbox: the reason cannot be edited, only dismissed (expect ERR)', `${as(OA)} update set_rejections set reason_code = 'other' where user_id = '${OA}'; reset role;`],
  ['outbox: someone else cannot dismiss a rejection', `${as(OB)} select dismiss_set_rejection('ob-range'); reset role;
    select dismissed_at is null as still_shown from set_rejections where user_id = '${OA}' and client_set_id = 'ob-range';`],
  ['outbox: dismissing hides it from the list but keeps the record, and dismissing twice is fine', `${as(OA)} select dismiss_set_rejection('ob-range'); select dismiss_set_rejection('ob-range'); select client_set_id from my_set_rejections() where client_set_id = 'ob-range'; reset role;
    select dismissed_at is not null as kept_and_marked from set_rejections where user_id = '${OA}' and client_set_id = 'ob-range';`],
  ['outbox: a refusal that happens again after dismissing shows up again', `${ob(OA, [{ ...rec('ob-range', 3, 900, [0.2]), calibratedTopDistance: 9 }])}
    ${as(OA)} select count(*)::int as shown from my_set_rejections() where client_set_id = 'ob-range'; reset role;`],
  ['outbox: dismissed rejections are purged after 90 days, not before', `update set_rejections set dismissed_at = now() - interval '91 days' where user_id = '${OA}' and client_set_id = 'ob-garbage';
    update set_rejections set dismissed_at = now() - interval '89 days' where user_id = '${OA}' and client_set_id = 'ob-empty';
    select private.purge_dismissed_set_rejections() as purged;
    select client_set_id from set_rejections where user_id = '${OA}' and client_set_id in ('ob-garbage', 'ob-empty') order by 1;
    select (select count(*)::int from set_rejections where user_id = '${OA}' and dismissed_at is null) as undismissed;`],
  ['outbox: the owner sees upload health by day, app version and reason', `${ob(OC, [
      { ...withQueue(rec('ob-h-1', 3, 900, [0.2]), Date.now() - 2 * 86400_000, 4), appVersion: 'health-test' },
      { ...withQueue(rec('ob-h-2', 3, 900, [0.2]), Date.now() - 30 * 60_000, 1), appVersion: 'health-test' },
      { ...rec('ob-h-3', 3, 900, [0.2]), endedAt: 1000, startedAt: 2000, appVersion: 'health-test' },
    ])}
    set role service_role;
    select outcome, reason_code, sets, waited_under_1h, waited_longer, most_attempts from sync_health_daily where app_version = 'health-test' order by outcome, reason_code;
    reset role;`],
  ['outbox: a signed-in person cannot read upload health (expect ERR)', `${as(OA)} select * from sync_health_daily; reset role;`],
);
Object.assign(checks, {
  'outbox: setup users and a challenge only OA is in': (r) => ok(r[r.length - 1][0].n === 3, JSON.stringify(r)),
  'outbox: a new set is accepted and keeps how long it waited and how many tries it took': (r) => {
    ok(statuses(r) === 'ob-1:accepted', statuses(r));
    const row = rs(r, 'stamped')[0];
    ok(row.stamped === true && row.upload_attempts === 3 && row.waited === true && row.reps === 5, JSON.stringify(row));
  },
  'outbox: the same set sent again is a duplicate and adds nothing': (r) => {
    ok(statuses(r) === 'ob-1:duplicate', statuses(r));
    const row = rs(r, 'tries')[0];
    ok(row.n === 1 && row.tries === 3, JSON.stringify(row));
  },
  'outbox: one bad set does not undo the others': (r) => {
    ok(statuses(r) === [
      'ob-long:rejected:too_long', 'ob-2:accepted', 'ob-empty:rejected:no_reps', 'ob-backwards:rejected:bad_times',
      'ob-garbage:rejected:bad_value', 'ob-range:rejected:bad_value', 'ob-nodevice:rejected:bad_value', ':rejected:bad_value',
    ].join(), statuses(r));
    const rej = r.find((x) => x[0] && 'reason_code' in x[0] && 'client_set_id' in x[0]).map((x) => `${x.client_set_id}:${x.reason_code}`).join();
    ok(rej === 'ob-backwards:bad_times,ob-empty:no_reps,ob-garbage:bad_value,ob-long:too_long,ob-nodevice:bad_value,ob-range:bad_value', rej);
    const stored = r.filter((x) => x[0] && 'client_set_id' in x[0] && !('reason_code' in x[0])).pop().map((x) => x.client_set_id).join();
    ok(stored === 'ob-1,ob-2', stored);
  },
  'outbox: a rejection stores the reason, the plain message and what the set looked like': (r) => {
    const row = rs(r, 'reason_code')[0];
    ok(row.reason_code === 'too_long' && /longer than 2 hours/.test(row.message) && row.rep_count === 3 && row.app_version === '1.2.0' && row.has_start === true, JSON.stringify(row));
  },
  'outbox: refusing the same set again updates its row, not a second one': (r) => {
    ok(statuses(r) === 'ob-long:rejected:too_long', statuses(r));
    ok(rs(r, 'n')[0].n === 1, JSON.stringify(r));
  },
  'outbox: a refused set that is later accepted loses its rejection': (r) => {
    ok(statuses(r) === 'ob-long:accepted', statuses(r));
    const row = rs(r, 'rejections')[0];
    ok(row.rejections === 0 && row.stored === 1, JSON.stringify(row));
  },
  'outbox: a set the person deleted answers deleted and is not stored again': (r) => {
    ok(statuses(r) === 'ob-1:deleted', statuses(r));
    ok(rs(r, 'n')[0].n === 0, JSON.stringify(r));
  },
  'outbox: an old build payload without queue data is accepted with no wait recorded': (r) => {
    ok(statuses(r) === 'ob-old:accepted', statuses(r));
    const row = rs(r, 'queued_at')[0];
    ok(row.queued_at === null && row.upload_attempts === null, JSON.stringify(row));
  },
  'outbox: submit_set still works the old way for installed builds': (r) => ok(rs(r, 'stored')[0].stored === true, JSON.stringify(r)),
  'outbox: a challenge attempt through the service role is accepted, with no reps allowed': (r) => ok(statuses(r) === 'ob-ch-1:accepted', statuses(r)),
  'outbox: a second attempt in a one-attempt challenge is rejected with its reason': (r) => {
    ok(statuses(r) === 'ob-ch-2:rejected:no_attempts_left', statuses(r));
    const row = rs(r, 'for_challenge')[0];
    ok(row.reason_code === 'no_attempts_left' && row.for_challenge === true, JSON.stringify(row));
  },
  'outbox: someone outside the challenge is rejected': (r) => ok(statuses(r) === 'ob-ch-3:rejected:not_in_challenge', statuses(r)),
  'outbox: a closed challenge is rejected as closed': (r) => ok(statuses(r) === 'ob-ch-4:rejected:challenge_closed', statuses(r)),
  'outbox: a challenge attempt sent straight to the database is refused with a reason': (r) => ok(statuses(r) === 'ob-ch-5:rejected:other', statuses(r)),
  'outbox: a challenge attempt with no reps still uses the attempt': (r) => ok(statuses(r) === 'ob-ch-6:rejected:not_in_challenge', statuses(r)),
  'outbox: a person sees only their own rejections': (r) => {
    const mine = rs(r, 'reason_code').map((x) => x.client_set_id);
    ok(mine.includes('ob-long') === false && mine.includes('ob-garbage') && mine.includes('ob-ch-2') && mine.includes('ob-ch-4'), JSON.stringify(mine));
    ok(rs(r, 'theirs').map((x) => x.theirs).join() === 'ob-ch-6', JSON.stringify(r));
    ok(rs(r, 'direct')[0].direct === 1, JSON.stringify(r));
  },
  'outbox: someone else cannot dismiss a rejection': (r) => ok(rs(r, 'still_shown')[0].still_shown === true, JSON.stringify(r)),
  'outbox: dismissing hides it from the list but keeps the record, and dismissing twice is fine': (r) => {
    ok(!r.some((x) => x[0] && x[0].client_set_id === 'ob-range'), JSON.stringify(r));
    ok(rs(r, 'kept_and_marked')[0].kept_and_marked === true, JSON.stringify(r));
  },
  'outbox: a refusal that happens again after dismissing shows up again': (r) => ok(rs(r, 'shown')[0].shown === 1, JSON.stringify(r)),
  'outbox: dismissed rejections are purged after 90 days, not before': (r) => {
    ok(rs(r, 'purged')[0].purged === 1, JSON.stringify(r));
    const left = r.find((x) => x[0] && 'client_set_id' in x[0]).map((x) => x.client_set_id).join();
    ok(left === 'ob-empty', left);
    ok(rs(r, 'undismissed')[0].undismissed >= 1, JSON.stringify(r));
  },
  'outbox: the owner sees upload health by day, app version and reason': (r) => {
    ok(statuses(r) === 'ob-h-1:accepted,ob-h-2:accepted,ob-h-3:rejected:bad_times', statuses(r));
    const rows = r.find((x) => x[0] && 'outcome' in x[0]).map((x) => `${x.outcome}:${x.reason_code}:${x.sets}:${x.waited_under_1h}:${x.waited_longer}:${x.most_attempts}`).join();
    ok(rows === 'accepted:null:2:1:1:4,rejected:bad_times:1:0:0:0', rows);
  },
});

// RFC 0012: the database decides whether the app must update. The minimum is raised only by a migration,
// so these steps set it directly as the table owner and put it back at the seeded 1.0.0 at the end.
steps.push(
  ['update check: the seeded minimum is 1.0.0, so no real version is blocked', `select minimum_version from app_minimum_version; select app_update_required('1.0.0') as at_min, app_update_required('1.3.3') as current, app_update_required('0.9.9') as below;`],
  ['update check: below the minimum is required, at or above is not', `update app_minimum_version set minimum_version = '1.3.3';
    select app_update_required('1.3.2') as below, app_update_required('1.3.3') as equal, app_update_required('1.3.4') as above_patch, app_update_required('1.4.0') as above_minor, app_update_required('2.0.0') as above_major, app_update_required('0.99.99') as lower_major;`],
  ['update check: parts compare as numbers, not text', `update app_minimum_version set minimum_version = '1.3.10';
    select app_update_required('1.3.9') as nine_below_ten, app_update_required('1.3.10') as ten_equal, app_update_required('1.3.11') as eleven_above, app_update_required('1.10.0') as minor_ten_above;
    update app_minimum_version set minimum_version = '1.3.9';
    select app_update_required('1.3.10') as ten_above_nine;`],
  ['update check: a missing or malformed version never blocks', `update app_minimum_version set minimum_version = '9.9.9';
    select app_update_required(null) as is_null, app_update_required('') as empty, app_update_required(' ') as blank, app_update_required('abc') as word, app_update_required('1.3') as two_parts, app_update_required('1.3.3.1') as four_parts, app_update_required('1.3.3-beta') as suffix, app_update_required('v1.3.3') as prefix, app_update_required('1.3.3 ') as trailing_space, app_update_required('1.-3.3') as negative, app_update_required('1.3.99999999999') as too_big, app_update_required('1.3.0') as real_below;`],
  ['update check: anyone can ask, signed in or not', `set role anon; select app_update_required('0.1.0') as anon_old, app_update_required('99.0.0') as anon_new; reset role;
    ${as(A)} select app_update_required('0.1.0') as user_old; reset role;`],
  ['update check: nobody can read the minimum through the API (expect ERR)', `set role anon; select minimum_version from app_minimum_version; reset role;`],
  ['update check: a signed-in person cannot read the minimum (expect ERR)', `${as(A)} select minimum_version from app_minimum_version; reset role;`],
  ['update check: a signed-in person cannot raise the minimum (expect ERR)', `${as(A)} update app_minimum_version set minimum_version = '9.9.9'; reset role;`],
  ['update check: a person cannot call the version parser directly (expect ERR)', `${as(A)} select private.parse_app_version('1.3.3'); reset role;`],
  ['update check: the stored minimum must be three plain numbers (expect ERR)', `update app_minimum_version set minimum_version = '1.3';`],
  ['update check: a second minimum row cannot be added (expect ERR)', `insert into app_minimum_version (id, minimum_version) values (false, '1.0.0');`],
  ['update check: put the minimum back at 1.0.0', `update app_minimum_version set minimum_version = '1.0.0'; select minimum_version from app_minimum_version;`],
);
Object.assign(checks, {
  'update check: the seeded minimum is 1.0.0, so no real version is blocked': (r) => {
    ok(r[0][0].minimum_version === '1.0.0', JSON.stringify(r));
    ok(r[1][0].at_min === false && r[1][0].current === false && r[1][0].below === true, JSON.stringify(r[1]));
  },
  'update check: below the minimum is required, at or above is not': (r) => {
    const row = r[0][0];
    ok(row.below === true && row.lower_major === true, JSON.stringify(row));
    ok(row.equal === false && row.above_patch === false && row.above_minor === false && row.above_major === false, JSON.stringify(row));
  },
  'update check: parts compare as numbers, not text': (r) => {
    const row = r[0][0];
    ok(row.nine_below_ten === true && row.ten_equal === false && row.eleven_above === false && row.minor_ten_above === false, JSON.stringify(row));
    ok(r[1][0].ten_above_nine === false, JSON.stringify(r[1]));
  },
  'update check: a missing or malformed version never blocks': (r) => {
    const row = r[0][0];
    const blocked = Object.entries(row).filter(([k, v]) => k !== 'real_below' && v !== false).map(([k]) => k);
    ok(blocked.length === 0, `these blocked: ${blocked.join()}`);
    ok(row.real_below === true, 'a well-formed version below the minimum still blocks');
  },
  'update check: anyone can ask, signed in or not': (r) => {
    ok(r[0][0].anon_old === true && r[0][0].anon_new === false, JSON.stringify(r[0]));
    ok(r[1][0].user_old === true, JSON.stringify(r[1]));
  },
  'update check: put the minimum back at 1.0.0': (r) => ok(r[0][0].minimum_version === '1.0.0', JSON.stringify(r)),
});

// RFC 0021: pose payloads store tracker and span; 1.3.x face payloads still score; RLS holds.
const poseCfg = bundled;
const poseStart = Date.now() - 90000;
const poseSet = {
  id: 'rfc21-pose',
  startedAt: poseStart,
  endedAt: poseStart + 4000,
  version: 2,
  tracker: 'upper_body_pose',
  calibratedTopSpan: 0.34,
  calibratedElbowAngle: 170,
  poseSampleHz: 30,
  depthTracking: true,
  timeZone: 'America/New_York',
  detectorConfig: poseCfg,
  reps: [{
    index: 1, timestamp: poseStart + 1800, startedAt: poseStart + 600, bottomAt: poseStart + 1100,
    quality: 'full', bottomDepthRatio: 0.95, minElbowAngle: 80, headBob: false, poseLostAtBottom: false,
    faceLostAtBottom: false, depthInferred: false,
  }],
  trace: [[0, 0], [600, 0.2], [1100, 0.95], [1800, 0]],
  traceResolutionMs: 100,
};
steps.push(
  ['rfc0021: a pose payload stores tracker, top span, and the pose trace',
    `${as(A)} select submit_set(${q(poseSet)}) is not null; reset role;
     select s.tracker, s.calibrated_top_span::float8 as span, s.calibrated_top_m, s.pose_sample_hz::float8 as hz,
            (select count(*) from set_traces t where t.set_id = s.id) as traces,
            (select r.bottom_depth_ratio::float8 from reps r where r.set_id = s.id) as bottom,
            c.algorithm_version
       from sets s join detector_configs c on c.id = s.detector_config_id
      where s.client_set_id = 'rfc21-pose';`],
  ['rfc0021: a 1.3.x face payload still stores and scores under version 4',
    `${as(A)} select submit_set(${q({ ...rec('rfc21-face', 2, 1500, [0.15]), detectorConfig: publishedV4, appVersion: '1.3.3' })}) is not null; reset role;
     select s.tracker, c.algorithm_version, (select count(*) from reps r where r.set_id = s.id) as reps
       from sets s join detector_configs c on c.id = s.detector_config_id
      where s.client_set_id = 'rfc21-face';`],
  ['rfc0021: another user cannot read the pose trace',
    `${as(B)} select count(*)::int as traces from set_traces t join sets s on s.id = t.set_id where s.client_set_id = 'rfc21-pose'; reset role;`],
  ['rfc0021: the version 6 config row exists and old version 4 sets keep version 4',
    `select algorithm_version, floor_distance_m::float8 as floor, min_elbow_flex_deg::float8 as flex
       from detector_configs where algorithm_version in (4, 6) order by algorithm_version;
     select c.algorithm_version from sets s join detector_configs c on c.id = s.detector_config_id where s.client_set_id = 'rfc21-face';`],
);
Object.assign(checks, {
  'rfc0021: a pose payload stores tracker, top span, and the pose trace': (r) => {
    const row = r[1][0];
    ok(row.tracker === 'upper_body_pose' && Math.abs(Number(row.span) - 0.34) < 1e-6 && row.calibrated_top_m == null, JSON.stringify(row));
    ok(Number(row.hz) === 30 && Number(row.traces) === 1 && Math.abs(Number(row.bottom) - 0.95) < 1e-6 && row.algorithm_version === 6, JSON.stringify(row));
  },
  'rfc0021: a 1.3.x face payload still stores and scores under version 4': (r) => {
    const row = r[1][0];
    ok(row.tracker === 'face_distance' && row.algorithm_version === 4 && Number(row.reps) === 2, JSON.stringify(row));
  },
  'rfc0021: another user cannot read the pose trace': (r) => ok(r[0][0].traces === 0, 'pose trace RLS leak'),
  'rfc0021: the version 6 config row exists and old version 4 sets keep version 4': (r) => {
    ok(r[0].length === 2 && r[0][0].algorithm_version === 4 && r[0][1].algorithm_version === 6, JSON.stringify(r[0]));
    ok(Number(r[0][1].floor) === 0 && r[0][1].flex == null, JSON.stringify(r[0][1]));
    ok(r[1][0].algorithm_version === 4, JSON.stringify(r[1]));
  },
});
