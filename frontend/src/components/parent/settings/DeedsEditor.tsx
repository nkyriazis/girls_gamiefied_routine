import type { Deed, DeedKind } from '@shared/types';
import { useGame } from '../../../context/GameContext';
import { describeCron } from '../cron';
import { useConfigSave } from '../useConfigSave';
import { CollectionEditor, type FormProps } from './CollectionEditor';
import { newId } from './model';
import { DEEDS_LIST, KIND_WORDS, kindOf } from '../../deedKinds';
import { IconField, KidsField, NumberField, SelectField, TextField, WhenField } from './fields';

const KINDS = Object.keys(KIND_WORDS) as DeedKind[];

function DeedForm({ value, onChange }: FormProps<Deed>) {
    const { users } = useGame();
    return (
        <>
            <TextField label="Όνομα" value={value.title} onChange={title => onChange({ ...value, title })} />
            <IconField value={value.icon} onChange={icon => onChange({ ...value, icon })} />
            <SelectField label="Είδος" value={kindOf(value)}
                options={KINDS.map(kind => ({ value: kind, label: KIND_WORDS[kind].option }))}
                onChange={kind => onChange({ ...value, kind: kind as Deed['kind'] })} />
            <NumberField label="Αστέρια" value={value.defaultStars} onChange={defaultStars => onChange({ ...value, defaultStars })} />
            <WhenField label="Διαθέσιμη από" cron={value.availabilityCron} onChange={availabilityCron => onChange({ ...value, availabilityCron })} />
            <NumberField label="Λήγει μετά από (ώρες)" value={value.expirationHours} min={0.5} step={0.5}
                onChange={expirationHours => onChange({ ...value, expirationHours })} />
            <KidsField label="Ποια παιδιά" users={users} value={value.eligibleUsers} kind={kindOf(value)}
                onChange={eligibleUsers => onChange({ ...value, eligibleUsers })} />
        </>
    );
}

// Chores and achievements (deedKinds.ts) the kids report done for stars.
export function DeedsEditor() {
    const { deeds, configWarnings } = useGame();
    const save = useConfigSave();
    const unreadable = (c: Deed) => configWarnings.some(w => w.kind === 'deed' && w.id === c.id);
    return (
        <CollectionEditor<Deed> title={DEEDS_LIST.title} empty={DEEDS_LIST.empty} addLabel={DEEDS_LIST.add} items={deeds} Form={DeedForm}
            create={() => ({ id: newId('deed'), title: '', icon: { type: 'emoji', value: '🧹' }, defaultStars: 10, availabilityCron: '0 17 * * *', expirationHours: 4, kind: 'chore' })}
            row={c => ({
                icon: c.icon, title: c.title, sub: `${KIND_WORDS[kindOf(c)].one} · ${describeCron(c.availabilityCron)} · ⭐ ${c.defaultStars}`,
                warning: unreadable(c) ? 'Η ώρα δεν διαβάζεται: δεν θα εμφανίζεται μέχρι να διορθωθεί' : undefined,
            })}
            isValid={c => c.title.trim() !== '' && Number.isInteger(c.defaultStars) && c.defaultStars >= 1 && c.expirationHours >= 0.5}
            save={(items, options) => save('deeds', items, options)} />
    );
}
