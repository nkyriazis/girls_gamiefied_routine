import { Component, type ContextType, type ErrorInfo, type ReactNode } from 'react';
import { GameContext } from './GameContext';
import { DEV, pageBuild, reloadedFor, reloadFor } from './build';

// A screen that throws while rendering would leave the page blank for good (#147: an old bundle given a STATE
// it doesn't fit). Under GameProvider, this reloads the page instead, at most once per build per tab (the same
// guard as a reload for a new build, build.ts), so a bug that throws on every load blanks it as before rather
// than reloading forever. 'dev' never reloads: the dev stack shows the error.
export class ReloadOnCrash extends Component<{ children: ReactNode }, { crashed: boolean }> {
    static contextType = GameContext;
    declare context: ContextType<typeof GameContext>;
    state = { crashed: false };

    static getDerivedStateFromError() {
        return { crashed: true };
    }

    componentDidCatch(error: Error, info: ErrorInfo) {
        console.error('A screen crashed', error, info.componentStack);
        const build = this.context?.hasState ? this.context.build : pageBuild();
        if (build !== DEV && pageBuild() !== DEV && reloadedFor() !== build) void reloadFor(build);
    }

    render() {
        return this.state.crashed ? null : this.props.children;
    }
}
