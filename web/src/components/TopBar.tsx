import { useTheme } from '../lib/theme.tsx';

const MODE_LABEL = { auto: '跟随系统', light: '浅色', dark: '深色' } as const;

export function TopBar({ nav = [] }: { nav?: { href: string; label: string }[] }) {
    const { mode, cycle } = useTheme();
    return (
        <div className="topbar">
            <div className="topbar-inner">
                <a href="/">全部 Lab</a>
                {nav.map((n) => (
                    <a key={n.href} href={n.href}>
                        {n.label}
                    </a>
                ))}
                <span className="spacer" />
                <button className="theme-toggle" type="button" onClick={cycle} title="Auto → Light → Dark">
                    主题：{MODE_LABEL[mode]}
                </button>
            </div>
        </div>
    );
}
