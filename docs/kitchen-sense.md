# Appliance messages on the kitchen wall

The existing Home Assistant poll on the wall supplies binary power states. No additional login, telemetry, household database, or new controls are needed. Only heater notices retain the existing off button. Use the development fixture at `/kiosk-preview?v1=home&alerts=sense` to test with synthetic readings.

The wall recognizes exact `binary_sensor.<name>_power` IDs. Supported names are `dryer`, `dishwasher`, `electric_vehicle` and exactly one of `washer`, `washing_machine`, or `clothes_washer`. Check the actual washer ID before relying on it. An unmatched or ambiguous reading stays hidden.

A device must have been on for at least a minute. After uninterrupted off readings, the wall says “likely finished” for the dryer (5 minutes), washer (10 minutes), and dishwasher (15 minutes). For the EV it says “Charging stopped” after 2 minutes. Power alone cannot establish cycle completion or battery charge level. Tune these initial delays against real cycles.

Notices expire after 30 minutes or when power resumes. A missing or unavailable reading, failed poll, or gap longer than 45 seconds clears observation history. Reloading starts a new session. A first reading of off never triggers a message. To verify on the wall, observe a normal cycle from running through the quiet period and check that the calendar remains visible.
