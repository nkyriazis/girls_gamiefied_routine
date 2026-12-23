import React, { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { DATA_SCHEMA_VERSION, type AppState, type ServerMessage } from '@shared/types';
import { GameContext, type EventListener } from './GameContext';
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
    funGames: [],
    exerciseAssignments: [],
    flowRuns: [],
    routineRuns: [],
    helpSeen: [],
    lessons: [],
    lessonRuns: [],
    examSheets: [],
    examResults: []
};

export const GameProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [state, setState] = useState<AppState>(EMPTY_STATE);
    const [isConnected, setIsConnected] = useState(false);
    const [hasState, setHasState] = useState(false);
    const listeners = useRef(new Set<EventListener>());

    const subscribe = useCallback((listener: EventListener) => {
        listeners.current.add(listener);
        return () => { listeners.current.delete(listener); };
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
                } else if (message.type !== 'HEARTBEAT' && !held && !reloading) {
                    listeners.current.forEach(listener => listener(message));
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

    return (
        <GameContext.Provider value={{
            ...state,
            flows: state.config.flows,
            rewards: state.config.rewards,
            deeds: state.config.deeds ?? [],
            isConnected,
            hasState,
            subscribe
        }}>
            {children}
        </GameContext.Provider>
    );
};
