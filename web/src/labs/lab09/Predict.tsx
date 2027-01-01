// Ask for a guess before showing a result: a wrong guess is what makes the result stick.
import { useState, type ReactNode } from 'react';
import { Card } from '../../components/ui.tsx';

export function Predict({ question, children }: { question: ReactNode; children: ReactNode }) {
    const [open, setOpen] = useState(false);
    return (
        <>
            <Card title="Predict first">
                <p>{question}</p>
                <button className={open ? 'ghost' : 'btn'} type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
                    {open ? 'Hide the result' : 'I have a guess: show the result'}
                </button>
            </Card>
            {open && children}
        </>
    );
}
