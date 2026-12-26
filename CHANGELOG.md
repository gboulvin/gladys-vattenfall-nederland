# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.1] - 2026-12-26

### Security

- Runtime dependency `ws` updated to 8.23.4 (GHSA-37g9-w4hg-h9qr: memory exhaustion through unbounded automatic pong replies).

### Fixed

- Memory growth: date formatters are now built once and reused instead of at every call.

## [1.1.0] - 2026-12-02

### Added

- First version of the Vattenfall Nederland integration, created from the Gladys JavaScript template.
- `Vattenfall dynamic tariff` device: current price, next quarter-hour price and today's average, from the hourly Dutch market prices (EnergyZero API, no account), with the supplier surcharge and VAT of the configuration.
- Energy contract template `Vattenfall dynamic contract` (delegated pricing): the half-hours measured by the user's own meter are priced at the market price of the moment; the `spot-nl` tariff calendar is fed with the market prices.
- Scene trigger `price_level_changed`, scene actions `refresh_prices` and `find_cheapest_window`, and the `dynamic_prices` dashboard widget.
- Manifest texts, documentation and cover image in English, French, German and Spanish; the integration is declared for the Netherlands (`NL`) and the cloud transport.

### Changed

- The SDK `@gladysassistant/integration-sdk` is already at its latest version (0.16.1).

### Removed

- The demo devices of the template (weather station, switch, light, plug, motion sensor, camera), the Open-Meteo example and their manifest entries, tests and documentation.

[Unreleased]: https://github.com/gboulvin/gladys-vattenfall-nederland/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/gboulvin/gladys-vattenfall-nederland/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/gboulvin/gladys-vattenfall-nederland/releases/tag/v1.1.0
