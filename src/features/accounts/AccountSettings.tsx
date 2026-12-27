import { useEffect, useState } from "react";
import { App, Modal } from "antd";
import { Camera, ChevronDown, MessageCircle, Phone, UserRound } from "lucide-react";
import { api } from "../../services/api";
import { useSession } from "../../stores/session";
import { queryClient } from "../../app/query";
import { ErrorState } from "../../components/common/ui";
import { SystemAvatar } from "../../components/common/SystemAvatar";
import { uploadFile } from "../media/upload";
import { signedUrl } from "../media/urls";
import PhoneSecurity from './PhoneSecurity';
import type { User } from "../../types/domain";

function isValidPhone(value: string) {
  const phone = value.trim();
  if (!phone) return true;
  if (!/^\+?[0-9 ()-]+$/.test(phone)) return false;
  return /^\+?[1-9]\d{6,14}$/.test(phone.replace(/[ ()-]/g, ""));
}
const systemAvatarOptions = [
  ...["清爽男生", "眼镜男生", "户外男生", "音乐男生"].map((label, index) => ({
    key: `avatar-${String(index + 1).padStart(2, "0")}`,
    label,
    group: "male",
  })),
  ...["针织女生", "温柔女生", "活力女生", "文艺女生"].map((label, index) => ({
    key: `avatar-${String(index + 5).padStart(2, "0")}`,
    label,
    group: "female",
  })),
  ...[
    "工程师",
    "教师",
    "医生",
    "设计师",
    "厨师",
    "科学家",
    "自然研究员",
    "商务职场",
  ].map((label, index) => ({
    key: `avatar-${String(index + 9).padStart(2, "0")}`,
    label,
    group: "career",
  })),
];

async function avatarFile(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 5 * 1024 * 1024
  )
    throw new Error("请选择不超过 5 MB 的 PNG、JPEG 或 WebP 图片");
  const bitmap = await createImageBitmap(file);
  try {
    if (Math.max(bitmap.width, bitmap.height) > 8192)
      throw new Error("头像图片尺寸过大");
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, 256, 256);
    const size = Math.min(bitmap.width, bitmap.height);
    context.drawImage(
      bitmap,
      (bitmap.width - size) / 2,
      (bitmap.height - size) / 2,
      size,
      size,
      0,
      0,
      256,
      256,
    );
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (value) => (value ? resolve(value) : reject(new Error("头像转换失败"))),
        "image/jpeg",
        0.88,
      ),
    );
    return new File([blob], "avatar.jpg", { type: "image/jpeg" });
  } finally {
    bitmap.close();
  }
}

export default function AccountSettings() {
  const { user, mode, setUser } = useSession();
  const { message } = App.useApp();
  const [phone, setPhone] = useState(user?.contact_phone ?? "");
  const [busy, setBusy] = useState("");
  const [avatarProgress, setAvatarProgress] = useState(0);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [avatarFilter, setAvatarFilter] = useState("all");
  const [errors, setErrors] = useState<Record<string, unknown>>({});
  useEffect(() => {
    setPhone(user?.contact_phone ?? "");
  }, [user?.contact_phone]);
  function update(value: User) {
    void queryClient.cancelQueries({ queryKey: ["me"] });
    setUser(value);
    queryClient.setQueryData(["me"], value);
  }
  async function perform(
    name: string,
    work: () => Promise<void>,
    errorGroup = name,
  ) {
    if (busy) return;
    setBusy(name);
    setErrors((current) => ({ ...current, [errorGroup]: null }));
    try {
      await work();
    } catch (value) {
      setErrors((current) => ({ ...current, [errorGroup]: value }));
    } finally {
      setBusy("");
    }
  }
  if (mode === "demo")
    return (
      <section className="panel account-settings">
        <h2>账号资料</h2>
        <p className="muted">连接真实后端后，可管理头像和联系信息。</p>
      </section>
    );
  return (
    <section className="panel account-settings">
      <PhoneSecurity />
      <div className="account-setting-disclosure wechat-binding-status">
        <div className="panel-heading">
          <h3><MessageCircle size={18} /> 微信账号</h3>
          <span className="tag">{user?.wechat_binding?.bound ? '已绑定微信账号' : '尚未绑定微信账号'}</span>
        </div>
        <p className="muted">{user?.wechat_binding?.bound
          ? '已与小程序账号关联，微信和手机号登录共享面试记录及权益。'
          : '请在小程序「个人资料与账号」中绑定微信，之后可使用微信快捷登录。'}</p>
      </div>

      <div className="panel-heading account-settings-heading">
        <h2>
          <UserRound size={18} /> 账号资料
        </h2>
        <span className="tag">个人资料</span>
      </div>
      <details className="account-setting-disclosure">
        <summary>
          <Camera size={17} />
          <span>
            <strong>个人头像</strong>
            <small>更换头像图片</small>
          </span>
          <span className="account-setting-action">修改</span>
          <ChevronDown className="profile-disclosure-chevron" size={17} />
        </summary>
        <div className="account-setting-group">
          <p className="muted">头像会裁为正方形，仅用于展示账号资料。</p>
          <div className="account-avatar-preview">
            {user?.system_avatar_key ? (
              <SystemAvatar
                avatarKey={user.system_avatar_key}
                label="当前系统头像"
              />
            ) : user?.avatar_url ? (
              <img src={signedUrl(user.avatar_url)} alt="当前头像" />
            ) : (
              <span className="account-avatar-initial">
                {user?.nickname.slice(0, 1)}
              </span>
            )}
            <div>
              <strong>选择一张喜欢的头像</strong>
              <small>可爱人物与职业主题，随时可以更换</small>
            </div>
          </div>
          <button
            type="button"
            className="btn secondary small"
            disabled={!!busy}
            onClick={() => setAvatarPickerOpen(true)}
          >
            <Camera size={14} /> 选择系统头像
          </button>
          <label className={`btn secondary small ${busy ? "disabled" : ""}`}>
            {busy === "avatar" ? `正在上传 ${avatarProgress}%` : "修改头像"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="visually-hidden"
              disabled={!!busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file)
                  void perform("avatar", async () => {
                    const image = await avatarFile(file);
                    const ticket = await uploadFile(
                      image,
                      {
                        filename: image.name,
                        content_type: image.type,
                        size: image.size,
                        media_type: "AVATAR",
                      },
                      setAvatarProgress,
                    );
                    update(await api.updateAvatar(ticket.asset_id));
                    void message.success("头像已更新");
                  });
              }}
            />
          </label>
          {errors.avatar != null && <ErrorState error={errors.avatar} />}
        </div>
      </details>
      <details className="account-setting-disclosure">
        <summary>
          <Phone size={17} />
          <span>
            <strong>联系手机号</strong>
            <small>{phone || "尚未填写"}</small>
          </span>
          <span className="account-setting-action">修改</span>
          <ChevronDown className="profile-disclosure-chevron" size={17} />
        </summary>
        <form
          className="account-setting-group account-setting-form"
          onSubmit={(event) => {
            event.preventDefault();
            void perform("phone", async () => {
              if (!isValidPhone(phone))
                throw new Error("请输入 7 至 15 位有效手机号，可带国家区号");
              update(await api.updateContact(phone));
              void message.success("联系手机号已保存");
            });
          }}
        >
          <p className="muted">
            仅作为可选联系信息，尚未认证，不用于登录或验证身份。
          </p>
          <label className="field">
            联系手机号
            <input
              type="tel"
              maxLength={24}
              autoComplete="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </label>
          <button className="btn secondary small" disabled={!!busy}>
            保存联系信息
          </button>
          {errors.phone != null && <ErrorState error={errors.phone} />}
        </form>
      </details>
      <Modal
        title="选择系统头像"
        open={avatarPickerOpen}
        onCancel={() => setAvatarPickerOpen(false)}
        footer={null}
        width={560}
        destroyOnHidden
      >
        <p className="system-avatar-intro">
          挑选一张喜欢的头像，应用到你的个人资料。
        </p>
        <div
          className="system-avatar-filters"
          role="group"
          aria-label="头像分类"
        >
          {(
            [
              ["all", "全部"],
              ["male", "男生"],
              ["female", "女生"],
              ["career", "职业主题"],
            ] as const
          ).map(([value, label]) => (
            <button
              type="button"
              key={value}
              className={avatarFilter === value ? "active" : ""}
              onClick={() => setAvatarFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="system-avatar-grid">
          {systemAvatarOptions
            .filter(
              (item) => avatarFilter === "all" || item.group === avatarFilter,
            )
            .map((item) => (
              <button
                type="button"
                key={item.key}
                className={`system-avatar-choice ${user?.system_avatar_key === item.key ? "selected" : ""}`}
                aria-pressed={user?.system_avatar_key === item.key}
                disabled={!!busy}
                onClick={() =>
                  void perform("avatar", async () => {
                    update(await api.updateSystemAvatar(item.key));
                    setAvatarPickerOpen(false);
                    void message.success("系统头像已更新");
                  })
                }
              >
                <SystemAvatar avatarKey={item.key} label={item.label} />
                <span>{item.label}</span>
              </button>
            ))}
        </div>
        {errors.avatar != null && <ErrorState error={errors.avatar} />}
      </Modal>
    </section>
  );
}
