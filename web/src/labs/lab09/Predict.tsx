// Ask for a guess before showing a result: a wrong guess is what makes the result stick.
import { useState, type ReactNode } from 'react';
import { Card, Zh } from '../../components/ui.tsx';

export function Predict({ question, children }: { question: ReactNode; children: ReactNode }) {
    const [open, setOpen] = useState(false);
    return (
        <>
            <Card title="Predict first" zh="先猜一猜">
                <p>{question}</p>
                <button className={open ? 'ghost' : 'btn'} type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
                    {open ? 'Hide the result' : 'I have a guess: show the result'}
                    <Zh>{open ? '收起结果' : '我猜好了，看结果'}</Zh>
                </button>
            </Card>
            {open && children}
        </>
    );
}
