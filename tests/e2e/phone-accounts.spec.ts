import { test, expect, type Page } from '@playwright/test';

async function fixture(page:Page, signed=false) {
  let user={id:'10000000',uid:'10000000',nickname:'手机账号验证',status:'ACTIVE',remaining_interviews:3,created_at:new Date().toISOString(),phone_verified:false,login_phone:null as string | null,has_phone_password:false,membership:{level:'FREE',active:false,expires_at:null}};
  const calls:{path:string;data:any;key:string | undefined;authorization:string | undefined}[]=[];
  if(signed)await page.addInitScript(user=>sessionStorage.setItem('interview-session',JSON.stringify({state:{token:'profile-before-bind',user,mode:'live'},version:0})),user);
  await page.route('**/api/v1/**',async route=>{
    const request=route.request();const path=new URL(request.url()).pathname;
    const body=request.method()==='GET'?null:request.postDataJSON();
    calls.push({path,data:body,key:request.headers()['idempotency-key'],authorization:request.headers()['authorization']});
    let data:any={items:[],total:0,page:1,page_size:20};
    if(path.endsWith('/auth/methods'))data={purposes:{REGISTER:true,LOGIN:true,BIND_PHONE:true,CHANGE_PHONE:true,RESET_PASSWORD:true},dev_login_enabled:true};
    if(path.endsWith('/sms-code')) data={challenge_id:`${body.purpose}-${body.phone_role || 'PUBLIC'}`,expires_in:300,resend_after:60,delivery:'aliyun',delivery_status:'SENT',message:'验证码已提交发送'};
    if(['/phone-register','/phone-login','/phone-password-login','/phone-password-reset','/phone-binding','/phone-change'].some(end=>path.endsWith(end))){
      user={...user,phone_verified:true,login_phone:body.phone,has_phone_password:true};
      data={access_token:'phone-account-token',expires_in:7200,user};
    }
    if(path.endsWith('/users/me'))data=user;
    if(path.endsWith('/users/me/consents'))data={policy_version:'1.0',items:['PRIVACY','TERMS','AI_PROCESSING'].map(consent_type=>({consent_type,policy_version:'1.0',revoked_at:null}))};
    if(path.endsWith('/billing/products'))data={items:[],payment_enabled:false};
    await route.fulfill({json:{code:'OK',message:'success',request_id:'sms-ui',data}});
  });
  return calls;
}

test('手机注册接收独立注册验证码，保留邀请参数且不恢复邮箱入口',async({page})=>{
  const calls=await fixture(page);
  await page.goto('/register?invite=FRIEND&promotion=PROMO');
  await expect(page.getByRole('tab',{name:'手机号登录',exact:true})).toHaveAttribute('aria-selected','true');
  await page.getByRole('button',{name:'注册账号',exact:true}).click();
  await page.getByLabel('手机号',{exact:true}).fill('13800138000');
  await page.getByLabel('设置新密码',{exact:true}).fill('Phone-browser-password-2026');
  await page.getByLabel('确认新密码',{exact:true}).fill('Phone-browser-password-2026');
  await page.getByRole('checkbox').check();
  await page.getByRole('button',{name:'获取验证码',exact:true}).click();
  await expect(page.getByRole('button',{name:/秒后重发/})).toBeDisabled();
  await page.getByLabel('短信验证码',{exact:true}).fill('246810');
  await page.getByRole('button',{name:'验证并注册',exact:true}).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const send=calls.find(r=>r.path.endsWith('/auth/sms-code'))!;
  expect(send.data.purpose).toBe('REGISTER');expect(send.key).toBeTruthy();
  const registration=calls.find(r=>r.path.endsWith('/phone-register'))!;
  expect(registration.data.invite_code).toBe('FRIEND');expect(registration.data.promotion_code).toBe('PROMO');
  expect(registration.key).toBeTruthy();expect(calls.some(r=>r.path.includes('/email'))).toBe(false);
});

test('短信发送网络失败后重试复用幂等键，验证码登录可完成',async({page})=>{
  const calls=await fixture(page);
  const keys:string[]=[];let count=0;
  await page.route('**/api/v1/auth/sms-code',async route=>{
    keys.push(route.request().headers()['idempotency-key']);
    if(++count===1){await route.abort('failed');return;}
    await route.fulfill({json:{code:'OK',message:'success',request_id:'retry',data:{challenge_id:'login-retry',expires_in:300,resend_after:60,delivery:'aliyun',delivery_status:'SENT',message:'验证码已提交发送'}}});
  });
  await page.goto('/login');
  await page.getByLabel('手机号',{exact:true}).fill('13800138000');
  await page.getByRole('checkbox').check();
  await page.getByRole('button',{name:'获取验证码',exact:true}).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button',{name:'获取验证码',exact:true}).click();
  await expect(page.getByRole('button',{name:/秒后重发/})).toBeDisabled();
  expect(keys).toHaveLength(2);expect(keys[0]).toBe(keys[1]);
  await page.getByLabel('短信验证码',{exact:true}).fill('246810');
  await page.getByRole('button',{name:'登录',exact:true}).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(calls.find(r=>r.path.endsWith('/phone-login'))?.data.challenge_id).toBe('login-retry');
});

test('个人中心绑定、换绑和重置密码使用各自的短信用途',async({page})=>{
  const calls=await fixture(page,true);
  await page.goto('/profile');
  await page.getByRole('button',{name:'绑定登录手机号',exact:true}).click();
  let modal=page.getByRole('dialog');
  await modal.getByLabel('登录手机号',{exact:true}).fill('13800138000');
  await modal.getByRole('button',{name:'获取手机验证码',exact:true}).click();
  await modal.getByLabel('手机验证码',{exact:true}).fill('246810');
  await modal.getByRole('button',{name:/^(确\s*定|OK)$/}).click();
  await expect(page.getByText('登录手机号已验证并绑定',{exact:true})).toBeVisible();
  await expect(page.locator('.phone-security')).toContainText('13800138000');
  await page.getByRole('button',{name:'修改登录手机号',exact:true}).click();
  modal=page.getByRole('dialog');
  await modal.getByRole('button',{name:'验证原手机号',exact:true}).click();
  await modal.getByLabel('原手机号验证码',{exact:true}).fill('246810');
  await modal.getByLabel('新手机号',{exact:true}).fill('13900139000');
  await modal.getByRole('button',{name:'获取手机验证码',exact:true}).click();
  await modal.getByLabel('新手机号验证码',{exact:true}).fill('246810');
  await modal.getByRole('button',{name:/^(确\s*定|OK)$/}).click();
  await expect(page.getByText('登录手机号已修改',{exact:true})).toBeVisible();
  await expect(page.locator('.phone-security')).toContainText('13900139000');
  const change=calls.find(r=>r.path.endsWith('/phone-change'))!;
  expect(change.data.current_challenge_id).toBe('CHANGE_PHONE-CURRENT');expect(change.data.challenge_id).toBe('CHANGE_PHONE-TARGET');
  await page.getByRole('button',{name:'重置登录密码',exact:true}).click();
  modal=page.getByRole('dialog');
  await modal.getByRole('button',{name:'获取手机验证码',exact:true}).click();
  await modal.getByLabel('手机验证码',{exact:true}).fill('246810');
  await modal.getByLabel('新登录密码',{exact:true}).fill('Updated-phone-password-2026');
  await modal.getByLabel('再次确认密码',{exact:true}).fill('Updated-phone-password-2026');
  await modal.getByRole('button',{name:/^(确\s*定|OK)$/}).click();
  await expect(page.getByText('登录密码已更新',{exact:true})).toBeVisible();
  expect(calls.filter(r=>r.path.endsWith('/sms-code')).map(r=>r.data.purpose)).toEqual(['BIND_PHONE','CHANGE_PHONE','CHANGE_PHONE','RESET_PASSWORD']);
  expect(calls.find(r=>r.path.endsWith('/phone-binding'))?.authorization).toBe('Bearer profile-before-bind');
  expect(change.authorization).toBe('Bearer phone-account-token');
});
