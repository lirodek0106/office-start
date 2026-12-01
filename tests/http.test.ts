import test from "node:test";
import assert from "node:assert/strict";
import { requestWithRetry } from "../collector/http";

test("일시적인 연결 실패는 한 번 재시도한다",async t=>{
  let calls=0;t.mock.method(globalThis,"fetch",async()=>{calls++;if(calls===1)throw new TypeError("Connection failed",{cause:{code:"ECONNRESET"}});return new Response("ok");});
  const response=await requestWithRetry("https://example.test/jobs");assert.equal(calls,2);assert.equal(await response.text(),"ok");
});
test("접근 제한과 호출 제한 응답은 반복 요청하지 않는다",async t=>{
  let calls=0;t.mock.method(globalThis,"fetch",async()=>{calls++;return new Response("blocked",{status:403});});
  assert.equal((await requestWithRetry("https://example.test/jobs")).status,403);assert.equal(calls,1);
});
test("일시적인 서버 오류는 한 번 재시도한다",async t=>{
  let calls=0;t.mock.method(globalThis,"fetch",async()=>new Response("result",{status:++calls===1?503:200}));
  assert.equal((await requestWithRetry("https://example.test/jobs")).status,200);assert.equal(calls,2);
});
