# Contributing

Contributions are welcome. For substantial changes, open an issue first to discuss the design and scope.

## Development setup

Clone the repository and install its dependencies:

```sh
git clone https://github.com/ranajahanzaib/agent-token-finops-enforcer.git
cd agent-token-finops-enforcer
make setup
```

`make setup` creates a random PostgreSQL password in a local owner-only `.env` file, which Git ignores. Start the local demonstration stack with `make dev`. The gateway uses unauthenticated simulated mode and all published ports bind to loopback; do not expose this configuration to a network.

## Validation

Run the available checks before opening a pull request:

```sh
make test
make lint
make build
```

Include tests for behavior changes and update the documentation when user-visible behavior or setup changes. Do not include `.env` files, credentials, provider data, or generated build artifacts in a contribution.

## Pull requests

Describe the change and its motivation, list the checks you ran, and link related issues. Keep pull requests focused and call out compatibility or migration impacts.
