// A PR has one primary group. The branch prefix is not proof of authorship.
export const engines=Object.freeze({
  dark:'다크엔진 · 다크초코',
  muse:'다크뮤즈 · 제작 및 자동화',
  cinema:'다크뮤즈 · 영상',
  assembly:'블록 조립 및 공통 모듈',
  core:'ASTRA · 엔진 코어',
  integration:'다크솔트 · 통합 실행',
  qa:'검증 및 실기기 도구',
  ai:'제미나이 · AI 및 전투',
  rpg:'RPG · 콘텐츠 및 시스템',
  assets:'모델 및 그래픽 에셋',
  game:'본편 및 UI 연동',
  docs:'문서 및 변경 이력',
  board:'개발 관리 도구',
  unknown:'분류 확인 필요'
});
export function classify(row){
  if(row.engine && Object.hasOwn(engines,row.engine))return row.engine;
  const paths=row.paths.join('\n').toLowerCase(),title=row.title.toLowerCase();
  if(paths.includes('tools/dark-salt-board'))return 'board';
  if(/dark_muse_video|\/cinema[_/]|video_engine/.test(paths)||/영상엔진|feat\(cinema\)/.test(title))return 'cinema';
  if(/\/src\/gemini\/|_gemini\.|\/gemini_/.test(paths)||/gemini .*batch/.test(title))return 'ai';
  if(/dark_muse|다크뮤즈/.test(paths+' '+title))return 'muse';
  if(/block_assembly|block_factory|common_module_core|블록엔진/.test(paths+' '+title))return 'assembly';
  if(/dark_salt_(engine|wave|parallel|one_click|failure|source_catalog)/.test(paths))return 'integration';
  if(/device[_-]qa|astra_(device|engine_qa|engine_release)|act1_release_readiness/.test(paths)||/astra (engine|device) qa|실기기 검증/.test(title))return 'qa';
  if(row.paths.every(x=>/\/(qa|tests?)\//.test(x)))return 'qa';
  if(/\/act1\.html/.test(paths)&&/스토리|퀘스트|hud|메뉴/.test(title))return 'game';
  if(/darkchoco|darkengine|다크엔진/.test(paths+' '+title))return 'dark';
  if(/\/astra_|\/test_astra_/.test(paths))return 'core';
  if(/\/assets\/(models|icons|textures)\//.test(paths)&&!paths.includes('/src/'))return 'assets';
  if(/\/src\/rpg\/|\/modules\//.test(paths))return 'rpg';
  if(/\/src\/act1\/|\/src\/(dungeon3d|dungeon_ui|main|ui|fsm)\.|\/(act1|index)\.html/.test(paths))return 'game';
  if(/\/src\/dungeon\//.test(paths))return 'dark';
  if(/\/assets\//.test(paths))return 'assets';
  if(row.paths.every(x=>/\/(qa|tests)\//.test(x)))return 'qa';
  if(/viewer-|anim-preview|interior3d_|village_scene|3d_kit|_3d_|wall_kit|town_props|aura_composer/.test(paths))return 'assets';
  if(/act1-world-demo|styles\/charselect/.test(paths))return 'game';
  if(/\/src\/(act1_|equipment_|town_portal|save_corrupt)/.test(paths))return 'rpg';
  if(/\/src\/(engine_frame|chunk_|render_|material_|v42_runtime)/.test(paths))return 'dark';
  if(/changelog\.md|\/docs\//.test(paths))return 'docs';
  return 'unknown';
}
export function groupHistory(rows,confirmations){
  const confirmed=new Map();
  for(const entry of confirmations){
    if(!Number.isSafeInteger(entry.pr)||!Object.hasOwn(engines,entry.engine)||
       !/^[A-Z0-9_-]{1,32}$/.test(entry.developer)||
       !/^https:\/\/github\.com\/sky1856\/Us-stock-chart\/pull\/\d+#issuecomment-\d+$/.test(entry.source)||
       !/^[a-f0-9]{40}$/.test(entry.head)||confirmed.has(entry.pr))throw Error('담당자 확인 자료 오류');
    confirmed.set(entry.pr,entry);
  }
  return rows.map(row=>{
    const entry=confirmed.get(row.pr);
    if(entry&&entry.head===row.head)return {...row,engine:entry.engine,developer:entry.developer,source:entry.source,roles:entry.roles,result:entry.note||row.result};
    return {...row,engine:classify(row)};
  });
}
