# KwanPass anchor on Render: Stellar Anchor Platform 5.0.1 with our config templates.
# Build context: services/anchor/platform
FROM stellar/anchor-platform:5.0.1
COPY config/assets.yaml.template config/stellar.toml.template /kwanpass/config/
COPY render/start.sh /kwanpass/start.sh
ENTRYPOINT ["/bin/bash", "/kwanpass/start.sh"]
