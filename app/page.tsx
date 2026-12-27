import Link from "next/link";

const milestones = [
  "起草通用公文",
  "提交部门主管审批",
  "行政终审归档",
  "通知与轨迹追踪",
];

export default function Home() {
  return (
    <main className="shell">
      <section className="hero">
        <p className="eyebrow">OA MVP Foundation</p>
        <h1>通用公文闭环工作台</h1>
        <p className="intro">
          当前骨架聚焦企业 OA 的最小可运行方向：围绕“起草、提交、两级审批、结果追踪”建立后续功能扩展的运行基线。
        </p>
        <div className="hero-actions">
          <Link href="/workbench">进入工作台</Link>
          <Link href="/login">登录入口</Link>
        </div>
      </section>

      <section className="panel" aria-labelledby="flow-title">
        <div>
          <p className="eyebrow">首批主路径</p>
          <h2 id="flow-title">从草稿到终审的可追踪闭环</h2>
        </div>
        <ol className="timeline">
          {milestones.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
      </section>
    </main>
  );
}
