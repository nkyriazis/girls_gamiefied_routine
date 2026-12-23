import React, { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { DATA_SCHEMA_VERSION, type AppState, type ServerMessage } from '@shared/types';
import { FullGameContext, GameContext, type EventListener, type GameState } from './GameContext';
import { eventShown, kidsOf, narrow, viewOf } from './kidView';
import { api } from '../api';
import { decide, fetchServed, pageBuild, reloadedFor, reloadFor } from './build';

// The server is the source of truth. It sends the whole AppState on connect and
// after every change; we replace ours with it. Reconnecting (after a network
// drop or a server restart) needs nothing extra: the server sends the state on
// connect. Events are one-off effects, delivered to listeners added with
// subscribe().
//
// Only a STATE from this page's own build is rendered (#147, build.ts): one from another build (a release
// landed) is held, the last screen stays, and the page reloads as soon as nginx serves that build, asked
// at every STATE and every CHECK_MS meanwhile. Events are dropped while a STATE is held. While nginx serves
// another build for longer than HOLD_MAX_MS (only one image moved), the page applies that build's STATEs, as
// before #147, so it never freezes on its last screen; it still reloads once nginx serves that build.

const RECONNECT_DELAY_MS = 3000;
// The server sends at least a heartbeat every 10 s. Silence for longer means
// the link is dead (e.g. Wi-Fi dropped without closing the socket): reconnect.
const STALE_MS = 25000;
// While a STATE from another build is held: how often nginx is asked what it serves
const CHECK_MS = 5000;

const EMPTY_STATE: AppState = {
    build: 'dev',
    config: {
        schemaVersion: DATA_SCHEMA_VERSION,
        users: [], tasks: [], routines: [], routineTasks: [], kidRoutines: [],
        flows: [], schedules: [], rewards: [], deeds: [], settings: { timezone: 'Europe/Athens' }
    },
    configVersion: { data: '', exercises: '' },
    configError: null,
    configWarnings: [],
    users: [],
    purchases: [],
    gifts: [],
    deedInstances: [],
    groupGames: [],
    exerciseAssignments: [],
    flowRuns: [],
    routineRuns: [],
    helpSeen: [],
    lessons: [],
    lessonRuns: [],
    examSheets: [],
    examResults: [],
    devices: [],
    pins: { parent: false, kids: [] }
};

export const GameProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [state, setState] = useState<AppState>(EMPTY_STATE);
    const [isConnected, setIsConnected] = useState(false);
    const [hasState, setHasState] = useState(false);
    // Which device this page is (the DEVICE message, #181): null for none, undefined until the server says
    const [deviceId, setDeviceId] = useState<string | null | undefined>(undefined);
    // `filtered`: hears only the events of what this device shows (the kids' screens); the parents' page hears all
    const listeners = useRef(new Set<{ fn: EventListener; filtered: boolean }>());

    const view = viewOf({
        hasState, deviceKnown: deviceId !== undefined, deviceId: deviceId ?? null, devices: state.devices,
        pins: state.pins, userIds: state.users.map(u => u.id)
    });
    // The events a screen hears follow what it shows: on her device the toasts and the closed-routine notice are hers only
    const viewRef = useRef(view);
    useEffect(() => { viewRef.current = view; });

    const subscribeAll = useCallback((fn: EventListener) => {
        const entry = { fn, filtered: false };
        listeners.current.add(entry);
        return () => { listeners.current.delete(entry); };
    }, []);
    const subscribe = useCallback((fn: EventListener) => {
        const entry = { fn, filtered: true };
        listeners.current.add(entry);
        return () => { listeners.current.delete(entry); };
    }, []);
    const adoptDevice = useCallback((id: string) => setDeviceId(id), []);

    // A page load renews the cookie's 400 days (and the server notes the device was seen)
    // A second tab of a device logged in from another tab learns it when it becomes visible
    useEffect(() => {
        const ask = () => { void api.touchDevice().then(r => { if (r.id) setDeviceId(r.id); }).catch(() => undefined); };
        ask();
        const visible = () => { if (document.visibilityState === 'visible') ask(); };
        document.addEventListener('visibilitychange', visible);
        return () => document.removeEventListener('visibilitychange', visible);
    }, []);

    useEffect(() => {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const url = `${protocol}//${window.location.host}/ws`;
        let socket: WebSocket;
        let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
        let stopped = false;

        let staleTimer: ReturnType<typeof setTimeout> | undefined;

        const mine = pageBuild();
        let held: AppState | null = null; // the latest STATE from another build
        let holding: { build: string; since: number } | null = null; // since when STATEs from that build came
        let checkTimer: ReturnType<typeof setTimeout> | undefined;
        let checking = false;
        let reloading = false;

        const apply = (payload: AppState) => {
            held = null;
            clearTimeout(checkTimer);
            setState(payload);
            setHasState(true);
        };
        // Asks nginx what it serves, then applies, reloads or keeps holding the latest STATE held
        const check = async () => {
            if (checking || reloading) return;
            checking = true;
            clearTimeout(checkTimer);
            const served = await fetchServed();
            checking = false;
            if (!held || stopped) return;
            const heldFor = holding ? Date.now() - holding.since : 0;
            const verdict = decide({ mine, server: held.build, served, reloadedFor: reloadedFor('release'), heldFor });
            if (verdict === 'reload') {
                reloading = true;
                if (await reloadFor(held.build, 'release')) return;
                reloading = false; // this tab can't remember a reload (no sessionStorage): applies as before
                apply(held);
            } else if (verdict === 'apply') {
                apply(held);
            } else {
                checkTimer = setTimeout(check, CHECK_MS);
            }
        };

        const connect = () => {
            socket = new WebSocket(url);
            const lost = () => {
                clearTimeout(staleTimer);
                socket.onclose = null;
                socket.close();
                setIsConnected(false);
                if (!stopped) reconnectTimer = setTimeout(connect, RECONNECT_DELAY_MS);
            };
            const alive = () => {
                clearTimeout(staleTimer);
                staleTimer = setTimeout(lost, STALE_MS);
            };
            socket.onopen = () => {
                setIsConnected(true);
                alive();
            };
            socket.onclose = lost;
            socket.onmessage = ({ data }) => {
                alive();
                const message: ServerMessage = JSON.parse(data);
                if (message.type === 'STATE') {
                    const build = message.payload.build;
                    if (decide({ mine, server: build, served: undefined, reloadedFor: null, heldFor: 0 }) === 'apply') {
                        holding = null;
                        apply(message.payload);
                    } else {
                        if (holding?.build !== build) holding = { build, since: Date.now() };
                        held = message.payload;
                        void check();
                    }
                } else if (message.type === 'DEVICE') {
                    setDeviceId(message.payload.id);
                } else if (message.type !== 'HEARTBEAT' && !held && !reloading) {
                    listeners.current.forEach(l => { if (!l.filtered || eventShown(viewRef.current, message)) l.fn(message); });
                }
            };
        };
        connect();

        return () => {
            stopped = true;
            clearTimeout(reconnectTimer);
            clearTimeout(staleTimer);
            clearTimeout(checkTimer);
            socket.onclose = null;
            socket.close();
        };
    }, []);

    const device = state.devices.find(d => d.id === deviceId) ?? null;
    const gameState = (of: AppState, kids: GameState['kids']): Omit<GameState, 'subscribe'> => ({
        ...of,
        flows: of.config.flows,
        rewards: of.config.rewards,
        deeds: of.config.deeds ?? [],
        isConnected,
        hasState,
        kids,
        view,
        device,
        adoptDevice
    });
    // On her device the lists are hers (kidView.ts, the one place that decides it); the parents' page reads `full`
    const full: GameState = { ...gameState(state, state.users), subscribe: subscribeAll };
    const shown: GameState = { ...gameState(narrow(state, view), kidsOf(state.users, view)), subscribe };

    return (
        <FullGameContext.Provider value={full}>
            <GameContext.Provider value={shown}>
                {children}
            </GameContext.Provider>
        </FullGameContext.Provider>
    );
};
