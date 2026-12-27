# PASSPOINT

PASSPOINT is an independent digital-options trading platform prototype.

## Current stage

The first version is a **demo-only** responsive web application. It does not connect to a broker, send real orders, accept deposits, or process withdrawals. Demo balances, generated prices, and trade outcomes are simulated and must not be interpreted as live market results or evidence of profitability.

The demo trade settlement compares the generated closing value with the simulated entry value and selected direction. The "Auto demo test" is deliberately labelled as a non-AI randomized simulation; it is not a trained model and must never be presented as an AI trading robot.

## Current interface

- Responsive mobile and desktop trading dashboard
- Demo balance and configurable expiry periods
- Higher / Lower manual demo orders
- Simulated chart and price feed
- Open-position countdown and trade history
- Clearly labelled automatic demo test mode

## Planned capabilities

1. User registration, login, and persistent demo accounts
2. Market-data integration with feed freshness checks
3. Strategy research, backtesting, and out-of-sample evaluation
4. Machine-learning decision engine with confidence calibration
5. Risk controls, trade limits, and an emergency stop
6. Broker execution adapter only where an official, authorized API is available
7. Auditable order and account activity
8. Security, monitoring, and deployment

## Development

The application uses React, TypeScript, and Vite.

```bash
npm install
npm run dev
```

To run the production build check:

```bash
npm run build
```

GitHub Actions runs the production build check on pushes and pull requests to `main`.

## Safety

Digital options are high risk. No AI model can guarantee winning trades. Live trading must remain disabled until a legitimate broker integration, security review, risk controls, and legal/compliance checks are complete.

This repository is separate from the existing AI Forex project.
