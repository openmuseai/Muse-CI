import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execute} from '../packages/providers/index.ts';
import {projectConfigSchema} from '../packages/projects/conventions.ts';
import {sourceManifest} from '../packages/providers/source.ts';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

test('generated release receipts do not change the code pin but actual source edits do',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'ci-review-source-'));
 try{
  execFileSync('git',['init','-b','main'],{cwd:root,stdio:'ignore'});
  await mkdir(path.join(root,'docs/releases/0.1.0/evidence'),{recursive:true});
  await writeFile(path.join(root,'main.ts'),'export const version=1;');
  const first=await sourceManifest(undefined,root);
  await writeFile(path.join(root,'docs/releases/0.1.0/CI-RUN.json'),'{}');
  await writeFile(path.join(root,'docs/releases/0.1.0/evidence/result.json'),'{}');
  assert.equal((await sourceManifest(undefined,root)).digest,first.digest);
  await writeFile(path.join(root,'main.ts'),'export const version=2;');
  assert.notEqual((await sourceManifest(undefined,root)).digest,first.digest);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('project checks only accept a declared executable and are pinned to the requirement repository',async()=>{
 const base={schema:'openmuse.project/1',id:'review',title:'Review',repositories:[{id:'main',title:'Main',path:'.'}]};
 assert.equal(projectConfigSchema.safeParse({...base,checks:{test:{executable:'sh',args:['-c','echo no']}}}).success,false);
 assert.equal(projectConfigSchema.safeParse({...base,checks:{test:{executable:'npm',args:['test'],cwd:'/other/repo'}}}).success,false);
 const node:any={id:'feature-report',title:'Run declared npm',kind:'agent',config:{tools:['project-check'],skills:[],materials:[],outputName:'check.json'}};
 const attempt:any={inputDigest:'a'.repeat(64),inputSnapshot:{projectContext:{digest:'config-pin',config:{checks:{'feature-report':{executable:'npm',args:['--version'],timeoutSeconds:10}}},hierarchy:{repositoryRoot:process.cwd()},skills:[],standards:[]}}};
 const result=await execute(node,attempt,undefined,new AbortController().signal);
 assert.equal(result.status,'succeeded');const report=JSON.parse(result.artifacts[0].content);
 assert.equal(report.realExecution,true);assert.equal(report.projectConfigDigest,'config-pin');assert.equal(report.exitCode,0);assert.match(report.stdout,/\d+\.\d+\.\d+/);
 delete attempt.inputSnapshot.projectContext.config.checks['feature-report'];
 const denied=await execute(node,attempt,undefined,new AbortController().signal);assert.equal(denied.status,'failed');assert.ok(denied.logs.some(l=>l.text==='PROJECT_CHECK_NOT_CONFIGURED'));
});
