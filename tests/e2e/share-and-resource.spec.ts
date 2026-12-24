import { test, expect } from '@playwright/test';

test('图表模块临时断开时首页仍可操作，刷新后恢复', async ({ page }) => {
  await page.route('**/src/components/charts/Charts.tsx*', route => route.abort());
  await page.goto('/login'); await page.getByRole('tab', { name:'体验账号', exact:true }).click(); await page.getByRole('checkbox').check();
  await page.getByRole('button',{name:'体验文字面试演示'}).click();
  await expect(page.getByRole('heading',{name:/开始练习吧/})).toBeVisible();
  await expect(page.getByText('图表暂时未能加载')).toBeVisible();
  await expect(page.getByRole('link',{name:'新建模拟面试'})).toBeVisible();
  await expect(page.getByText('Unexpected Application Error!')).toHaveCount(0);
  await page.unroute('**/src/components/charts/Charts.tsx*'); await page.reload();
  await expect(page.getByRole('heading',{name:/开始练习吧/})).toBeVisible();
});

test('公开分享免登可读且登录返回原题，不暴露私有报告',async({page})=>{
  const token='abcdefghijklmnopqrstuvwx';
  await page.route('**/api/v1/shares/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    const data=path.endsWith('/visits')?{visit_id:'visit'}:{token,scene:'CHALLENGE',title:'这道面试题，你会怎么回答？',question:'如何设计接口的版本管理策略？',generalized:true,invite_code:'INVITEDEMO',disclaimer:'训练评分仅供参考。'};
    await route.fulfill({json:{code:'OK',message:'success',data,request_id:'share-public-test'}});
  });
  await page.goto('/shared/'+token);
  await expect(page.getByRole('heading',{name:'这道面试题，你会怎么回答？'})).toBeVisible();
  await expect(page.getByText('如何设计接口的版本管理策略？')).toBeVisible();
  await expect(page.getByText('我的作答',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'挑战这道题，获得 AI 点评'}).click();
  await expect(page).toHaveURL(/\/login\?invite=INVITEDEMO&returnTo=/);
});

test('分享挑战作答三轮后展示六维点评',async({page})=>{
  const token='abcdefghijklmnopqrstuvwx';let answered=0;
  const dimensions=['技术准确性','分析思路','专业深度','实践应用','边界与权衡','表达结构'].map(name=>({name,score:75,feedback:'围绕本次作答给出训练建议。',evidence:['分析边界']}));
  await page.addInitScript(()=>sessionStorage.setItem('interview-session',JSON.stringify({state:{token:'fixture',user:{id:'10000000',uid:'10000000',nickname:'测试用户'},mode:'live'},version:0})));
  await page.route('**/api/v1/**',async route=>{
    const path=new URL(route.request().url()).pathname;let data:unknown={};
    if(path.endsWith('/visits'))data={visit_id:'visit'};
    else if(path.endsWith('/claim'))data={attributed:true};
    else if(path==='/api/v1/shares/'+token)data={token,scene:'CHALLENGE',title:'邀请你挑战',question:'如何设计接口兼容策略？',disclaimer:'训练评分仅供参考。'};
    else if(path.includes('/share-challenges/')||path.endsWith('/challenges')){
      if(path.endsWith('/answers'))answered++;
      data={id:'challenge',status:answered>=3?'COMPLETED':'IN_PROGRESS',rounds:Array.from({length:Math.min(answered+1,3)},(_,i)=>({round_no:i+1,question:'第'+(i+1)+'轮：请分析边界',answer:i<answered?'分析边界，比较方案，验证效果。':null})),...(answered>=3?{report:{overall_score:75,dimensions,suggestions:['补充验证方法'],reference_approach:'比较方案及边界'}}:{})};
    }
    await route.fulfill({json:{code:'OK',message:'success',data,request_id:'challenge-test'}});
  });
  await page.goto('/shared/'+token);await page.getByRole('button',{name:'挑战这道题，获得 AI 点评'}).click();
  for(let i=0;i<3;i++){await page.getByRole('textbox',{name:'本题回答'}).fill('分析边界，比较方案，验证效果。');await page.getByRole('button',{name:'提交，继续追问',exact:true}).click();}
  await expect(page.getByRole('heading',{name:'本题复盘 · 75'})).toBeVisible();
  for(const dimension of dimensions)await expect(page.getByRole('heading',{name:dimension.name+' · 75',exact:true})).toBeVisible();
});
