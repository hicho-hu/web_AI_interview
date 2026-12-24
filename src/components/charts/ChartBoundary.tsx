import { Component, type ReactNode } from 'react';

export default class ChartBoundary extends Component<{ children: ReactNode; label?: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="chart-empty" role="status"><p>{this.props.label || '图表暂时未能加载'}</p><small>面试记录与评分仍可正常查看。</small><button className="btn secondary" onClick={() => window.location.reload()}>重新加载图表</button></div>;
  }
}
