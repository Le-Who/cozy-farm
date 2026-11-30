import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { commissionPlayer } from './commission-player.ts'
import { dishDefinitions, foodDescriptors, ingredientCount, restoreCurrentFarm, unitPrice } from '../../src/farm.ts'
import { bayProductId, reserveShopGoods } from '../../src/harbour-economy.ts'
import { setBayShopPrice, syncBayShopProducts } from '../../src/bay-shop-model.ts'
import { placeShopQuantity } from '../../src/bay-shop-quantity.ts'
import { describeFood } from '../../src/intent-orders.ts'
import { getNeighborFoodRecovery } from '../../src/neighbor-food-recovery.ts'

/** The same ordinary reducer route as neighbor-shelf-exact-entry.test.ts, not a hand-built save. */
export async function oneJarD16() {
  const opening = JSON.parse(await readFile(new URL('./home-progress-actions.json',import.meta.url),'utf8'))
  const p = commissionPlayer(opening)
  assert.deepEqual([p.actions,p.state.day,p.state.village.residents,p.state.dishes.orchardTart],[107,14,['bea','finn'],1])
  p.fruit('apple',3);p.fruit('pear',3);p.visit('village')
  assert.equal(p.act('completeSignature',{base:'preserves',ingredients:[{id:'apple',quantity:1},{id:'pear',quantity:1}]},
    {family:'preserves',processing:'silky',fruit:[],steps:['mix','pour']}).recipeId,'s1')
  p.act('repeatSignature','s1');p.act('joinNeighborPlan','bea:1');p.act('serveNeighborPlan','bea:1','signature:s1')
  const farm=p.state
  // Match the two rows in production harbourGoods so normal entry does not rewrite placeholder art.
  const descriptors=new Map(foodDescriptors(farm).map(offer=>[offer.id,offer]))
  const tart={kind:'dishes',item:'orchardTart',quantity:1}, tartId=bayProductId(tart), tartFood=descriptors.get(tartId)
  const recipeId='signature:s1', recipe=descriptors.get(recipeId)
  assert.ok(tartFood&&recipe?.source==='signature')
  const tartProduct={id:tartId,identity:tartId,name:dishDefinitions.orchardTart.name,image:'/art/lavender/ui-tart.webp',
    quantity:ingredientCount(farm,tart),basePrice:unitPrice(tart,farm),tags:[...tartFood.ingredients,...describeFood(tartFood)]}
  const jarProduct={id:recipeId,identity:recipeId,name:recipe.name,image:`/art/lavender/ui-signature-${recipe.processing}.webp`,
    quantity:recipe.count,basePrice:recipe.sellPrice,tags:[...recipe.ingredients,...describeFood(recipe),recipe.processing??'bright'],signature:true}
  for(const [i,product,n] of [[0,tartProduct,1],[2,jarProduct,2]])
    assert.ok(placeShopQuantity(farm.bayShop,i,product,n,(id,count)=>reserveShopGoods(farm,id,count)))
  assert.ok(setBayShopPrice(farm.bayShop,2,16))
  p.reload()
  const initial=structuredClone(p.state), saleStart=structuredClone(initial)
  const recovery=getNeighborFoodRecovery(initial,'bea:1')
  assert.deepEqual([p.actions,initial.day,initial.island,initial.coins,initial.culinary.stock.s1,initial.bayShop.open,initial.bayShop.visitor],
    [122,16,'village',68,0,false,null])
  assert.deepEqual(initial.bayShop.slots.map(s=>s&&[s.product.id,s.quantity,s.price]),
    [['dish:orchardTart',1,25],null,[recipeId,2,16],null])
  assert.deepEqual([recovery.state,recovery.shelved,recovery.warehouse],['spent',2,undefined])
  assert.equal(syncBayShopProducts(structuredClone(initial.bayShop),[tartProduct,jarProduct]),false)
  // A controlled buyer comparator, in its own browser context, not the normal exact-save run.
  assert.ok(setBayShopPrice(saleStart.bayShop,0,10_000));assert.ok(setBayShopPrice(saleStart.bayShop,2,1))
  assert.deepEqual(restoreCurrentFarm(structuredClone(saleStart)),saleStart)
  return {initial,saleStart}
}
