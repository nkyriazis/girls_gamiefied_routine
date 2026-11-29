import type { Chore, ChoreKind } from '@shared/types';
import { useGame } from '../../../context/GameContext';
import { describeCron } from '../cron';
import { useConfigSave } from '../useConfigSave';
import { CollectionEditor, type FormProps } from './CollectionEditor';
import { newId } from './model';
import { CHORES_LIST, KIND_WORDS, kindOf } from '../../choreKinds';
import { IconField, KidsField, NumberField, SelectField, TextField, WhenField } from './fields';

const KINDS = Object.keys(KIND_WORDS) as ChoreKind[];

function ChoreForm({ value, onChange }: FormProps<Chore>) {
    const { users } = useGame();
    return (
        <>
            <TextField label="Όνομα" value={value.title} onChange={title => onChange({ ...value, title })} />
            <IconField value={value.icon} onChange={icon => onChange({ ...value, icon })} />
            <SelectField label="Είδος" value={kindOf(value)}
                options={KINDS.map(kind => ({ value: kind, label: KIND_WORDS[kind].option }))}
                onChange={kind => onChange({ ...value, kind: kind as Chore['kind'] })} />
            <NumberField label="Αστέρια" value={value.defaultStars} onChange={defaultStars => onChange({ ...value, defaultStars })} />
            <WhenField label="Διαθέσιμη από" cron={value.availabilityCron} onChange={availabilityCron => onChange({ ...value, availabilityCron })} />
            <NumberField label="Λήγει μετά από (ώρες)" value={value.expirationHours} min={0.5} step={0.5}
                onChange={expirationHours => onChange({ ...value, expirationHours })} />
            <KidsField label="Ποια παιδιά" users={users} value={value.eligibleUsers} kind={kindOf(value)}
                onChange={eligibleUsers => onChange({ ...value, eligibleUsers })} />
        </>
    );
}

// Chores and achievements (choreKinds.ts) the kids report done for stars.
export function ChoresEditor() {
    const { chores, configWarnings } = useGame();
    const save = useConfigSave();
    const unreadable = (c: Chore) => configWarnings.some(w => w.kind === 'chore' && w.id === c.id);
    return (
        <CollectionEditor<Chore> title={CHORES_LIST.title} empty={CHORES_LIST.empty} addLabel={CHORES_LIST.add} items={chores} Form={ChoreForm}
            create={() => ({ id: newId('chore'), title: '', icon: { type: 'emoji', value: '🧹' }, defaultStars: 10, availabilityCron: '0 17 * * *', expirationHours: 4, kind: 'chore' })}
            row={c => ({
                icon: c.icon, title: c.title, sub: `${KIND_WORDS[kindOf(c)].one} · ${describeCron(c.availabilityCron)} · ⭐ ${c.defaultStars}`,
                warning: unreadable(c) ? 'Η ώρα δεν διαβάζεται: δεν θα εμφανίζεται μέχρι να διορθωθεί' : undefined,
            })}
            isValid={c => c.title.trim() !== '' && Number.isInteger(c.defaultStars) && c.defaultStars >= 1 && c.expirationHours >= 0.5}
            save={(items, options) => save('chores', items, options)} />
    );
}
