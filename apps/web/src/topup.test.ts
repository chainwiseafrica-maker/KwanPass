import { describe, expect, it } from "vitest";
import { savePendingTopUp, loadPendingTopUp, clearPendingTopUp, confirmedCredit, topUpKey } from "./topup";
const values=new Map<string,string>();
const storage={getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{values.set(k,v);},removeItem:(k:string)=>{values.delete(k);}};
const pending={id:"aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",url:"https://anchor.test/pay",card:"42",amount:"20.00"};
describe("top-up persistence",()=>{
 it("resumes the same payment after reload and isolates network and card",()=>{
  const key=topUpKey("testnet","fare","42"); savePendingTopUp(key,pending,storage);
  expect(loadPendingTopUp(key,storage)).toEqual(pending);
  expect(loadPendingTopUp(topUpKey("testnet","fare","43"),storage)).toBeNull();
  expect(loadPendingTopUp(topUpKey("other","fare","42"),storage)).toBeNull();
  clearPendingTopUp(key,storage);expect(loadPendingTopUp(key,storage)).toBeNull();
 });
 it("ignores malformed storage",()=>{storage.setItem("bad","{");expect(loadPendingTopUp("bad",storage)).toBeNull();});
 it("does not confirm from completion alone or a credit for another card or payment",()=>{
  const credit={card:"42",amount:"200000000",paymentHash:"payment",hash:"credit"};
  expect(confirmedCredit(pending,{status:"completed",stellar_transaction_id:"payment"})).toBeNull();
  expect(confirmedCredit(pending,{status:"completed",stellar_transaction_id:"payment",credit:{...credit,card:"43"}})).toBeNull();
  expect(confirmedCredit(pending,{status:"completed",stellar_transaction_id:"other",credit})).toBeNull();
  expect(confirmedCredit(pending,{status:"completed",stellar_transaction_id:"payment",credit})).toEqual(credit);
 });
});
