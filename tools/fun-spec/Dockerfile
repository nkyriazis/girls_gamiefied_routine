# Quint + Apalache (Java) and Node 24 (the rules are TypeScript that Node runs with its types stripped).
# Apalache is downloaded at build time so runs don't fetch ~190 MB each time. See README.md.
FROM node:24-bookworm-slim AS node
FROM eclipse-temurin:21-jdk
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm
RUN npm install -g @informalsystems/quint@0.35.0
RUN mkdir /tmp/warm && cd /tmp/warm \
    && printf 'module warm {\n  var x: int\n  action init = x'"'"' = 0\n  action step = x'"'"' = x\n  val ok = x == 0\n}\n' > warm.qnt \
    && quint verify warm.qnt --invariant ok --max-steps 1 \
    && rm -rf /tmp/warm
WORKDIR /repo
