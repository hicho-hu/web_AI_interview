import type { ProductCatalog } from '../../types/domain';

export const demoCatalog: ProductCatalog = {
  "payment_enabled": false,
  "development_mock_payment": true,
  "items": [
    {
      "code": "SINGLE",
      "new_user_only": false,
      "new_user_window_days": 7,
      "name": "单次补充包",
      "kind": "SINGLE",
      "amount_minor": 990,
      "original_minor": 990,
      "credits": 1,
      "interview_credits": null,
      "vip_days": 0,
      "validity_days": 30,
      "currency": "CNY",
      "description": "1次通用模拟面试，可任选文字、语音或视频；次数一次性到账、长期有效；不含VIP。"
    },
    {
      "code": "STARTER",
      "new_user_only": true,
      "new_user_window_days": 7,
      "name": "新手7天启航包",
      "kind": "PACK",
      "amount_minor": 1990,
      "original_minor": 1990,
      "credits": 3,
      "interview_credits": {
        "TEXT": 1,
        "VOICE": 1,
        "VIDEO": 1
      },
      "vip_days": 7,
      "validity_days": 7,
      "currency": "CNY",
      "description": "仅注册7天内且从未成功支付的用户首单可购，退款不恢复资格。含7天VIP及文字、语音、视频各1次。次数一次性到账、长期有效，不自动续费。"
    },
    {
      "code": "PACK_10",
      "new_user_only": false,
      "new_user_window_days": 7,
      "name": "30天求职冲刺包",
      "kind": "MONTH",
      "amount_minor": 5990,
      "original_minor": 5990,
      "credits": 10,
      "interview_credits": {
        "TEXT": 4,
        "VOICE": 4,
        "VIDEO": 2
      },
      "vip_days": 30,
      "validity_days": 30,
      "currency": "CNY",
      "description": "30天VIP全库真题实操，加10次模拟面试（文字4、语音4、视频2）。次数一次性到账、长期有效，不按月补发。可重复购买，不自动续费。"
    },
    {
      "code": "MONTHLY",
      "new_user_only": false,
      "new_user_window_days": 7,
      "name": "90天求职进阶包",
      "kind": "QUARTER",
      "amount_minor": 12900,
      "original_minor": 12900,
      "credits": 20,
      "interview_credits": {
        "TEXT": 8,
        "VOICE": 8,
        "VIDEO": 4
      },
      "vip_days": 90,
      "validity_days": 90,
      "currency": "CNY",
      "description": "90天VIP全库真题实操，加20次模拟面试（文字8、语音8、视频4）。次数一次性到账、长期有效，不按月补发。可重复购买，不自动续费。"
    },
    {
      "code": "VIP_MONTHLY",
      "new_user_only": false,
      "new_user_window_days": 7,
      "name": "真题VIP月卡",
      "kind": "MONTH",
      "amount_minor": 2990,
      "original_minor": 2990,
      "credits": 0,
      "interview_credits": {
        "TEXT": 0,
        "VOICE": 0,
        "VIDEO": 0
      },
      "vip_days": 30,
      "validity_days": 30,
      "currency": "CNY",
      "description": "30天VIP，解锁全部已发布大厂真题、AI追问、复盘与讲解；不含模拟面试次数。不自动续费。"
    }
  ]
};
