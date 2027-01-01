// Pages only read. This line names the data source on show and the separate command that measures
// into it; after that command finishes, "Reload data" rereads the files without leaving the page.
import { useSource } from '../lib/api.ts';
import { Zh } from './ui.tsx';

export function MeasureHint({ id, onReload }: { id: string; onReload: () => void }) {
    const source = useSource();
    if (!source) return null;
    return (
        <div className="measurebar">
            <span className="sub">
                To measure this lab into <b>{source.name}</b>, run{' '}
                <code>
                    ./lab {id} --source {source.name}
                </code>{' '}
                in a terminal ({source.runner === 'aws' ? 'it runs on the AWS GPU box' : 'it runs on this machine'}), then reload.
                <Zh>
                    想把这个 Lab 的数据测进 <b>{source.name}</b>，就在终端运行上面的命令（
                    {source.runner === 'aws' ? '会在 AWS 的 GPU 机器上运行' : '就在本机运行'}），然后重新加载。
                </Zh>
            </span>
            <button className="ghost" type="button" onClick={onReload}>
                Reload data
            </button>
        </div>
    );
}
