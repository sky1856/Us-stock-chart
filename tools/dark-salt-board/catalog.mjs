import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {engines,groupHistory} from './engines.mjs';
const load=async name=>JSON.parse(await readFile(new URL(name,import.meta.url),'utf8'));
const rows=groupHistory(await load('history.json'),await load('confirmations.json'));
const meta=await load('snapshot.json');
const dir=new URL('./engines/',import.meta.url);
await mkdir(dir,{recursive:true});
const url='https://github.com/sky1856/Us-stock-chart';
const states={merged:'본편 병합',module:'모듈 검수 통과 · 미병합',pending:'미병합 · 완료 미확인'};
const escape=s=>String(s).replace(/[\r\n]/g,' ').replace(/[|]/g,'&#124;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/([\[\]*_`])/g,'\\$1');
let summary='# 다크솔트 엔진별 개발 이력\n\n각 PR은 대표 엔진 또는 분야 한 곳에만 집계합니다. 아래 숫자는 기능 수가 아닌 PR 수입니다. 담당자 회신이 없는 분류는 파일과 제목을 바탕으로 한 초안입니다. 본편 병합과 닷의 최종 승인은 별도로 관리합니다.\n\n';
summary+='수집 기준 '+meta.at+' · main [이력 기준 커밋]('+url+'/commit/'+meta.main+'). 개별 PR의 커밋이 바뀌면 회신을 다시 확인합니다. 아래 목록에는 보드에 등록하지 않은 작업의 선점 상태가 포함되지 않습니다. [협업 스레드]('+url+'/pull/1)에서 진행 중인 선점을 함께 확인하세요.\n\n';
summary+='[담당자 회신 요청]('+url+'/pull/1#issuecomment-8133833578) · [개발 보드](../README.md)\n\n';
summary+='| 엔진 및 분야 | 본편 병합 | 모듈 검수 통과 · 미병합 | 미병합 참고 | 합계 | 담당자 확인 |\n|---|---:|---:|---:|---:|---:|\n';
const counts=list=>[...Object.keys(states).map(s=>list.filter(x=>x.status===s).length),list.length,list.filter(x=>x.source).length].join(' | ');
for(const [id,name] of Object.entries(engines)){
  const list=rows.filter(x=>x.engine===id);
  if(!list.length)continue;
  summary+='| ['+name+']('+id+'.md) | '+counts(list)+' |\n';
  let body='# '+name+'\n\n[전체 엔진 목록](README.md) · '+list.length+'건\n\n브랜치 표기는 실제 개발자와 다를 수 있습니다. 파일 링크에서 전체 변경 내역을 확인할 수 있습니다.\n';
  for(const [status,label] of Object.entries(states)){
    const items=list.filter(t=>t.status===status);
    if(!items.length)continue;
    body+='\n## '+label+' ('+items.length+'건)\n\n| PR | 작업 | 개발자 또는 브랜치 | 커밋 | 변경 파일 | 검증 근거 |\n|---|---|---|---|---|---|\n';
    for(const x of items){
      const pr=url+'/pull/'+x.pr;
      const who=x.source?'['+escape(x.developer)+']('+x.source+') · '+escape(x.roles||''):'브랜치 '+escape(x.owner);
      const result=x.source||x.url?'['+escape(x.result||'근거')+']('+(x.source||x.url)+')':'원문 확인';
      body+='| [#'+x.pr+']('+pr+') | '+escape(x.title)+' | '+who+' | ['+x.head.slice(0,8)+']('+url+'/commit/'+x.head+') | ['+x.paths.length+'개]('+pr+'/files) | '+result+' |\n';
    }
  }
  await writeFile(new URL(id+'.md',dir),body);
}
summary+='| **전체** | '+counts(rows)+' |\n';
await writeFile(new URL('README.md',dir),summary);
