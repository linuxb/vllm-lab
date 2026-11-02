import { useTheme } from '../lib/theme.tsx';

const MODE_LABEL = { auto: 'Auto', light: 'Light', dark: 'Dark' } as const;

export function TopBar({ nav = [] }: { nav?: { href: string; label: string }[] }) {
    const { mode, cycle } = useTheme();
    return (
        <div className="topbar">
            <div className="topbar-inner">
                <a href="/">All labs</a>
                {nav.map((n) => (
                    <a key={n.href} href={n.href}>
                        {n.label}
                    </a>
                ))}
                <span className="spacer" />
                <button className="theme-toggle" type="button" onClick={cycle} title="Auto → Light → Dark">
                    Theme: {MODE_LABEL[mode]}
                </button>
            </div>
        </div>
    );
}
