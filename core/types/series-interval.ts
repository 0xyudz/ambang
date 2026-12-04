/**
 * How much time one candle in a series covers.
 *
 * The engine was written against daily candles and named its window parameter
 * `lookbackDays`, which was true only while every series was daily. Comparing
 * two resolutions of the same pool (the Resolution Gap feature) put hourly
 * candles through the same engine, and from that moment the name was a lie:
 * `lookbackDays: 720` selected 720 **hours**, which is 30 days, while every
 * label on screen still said "720 days".
 *
 * The field name stays, because renaming it would move `resultHash` for every
 * stored receipt and invalidate the committed fixture, and because the value is
 * still a candle count in both cases. What changes is that the interval travels
 * with the series, so a caller that reads `lookbackDays` can ask this module
 * what the window actually spans instead of assuming.
 *
 * `minute` and `second` are deliberately absent: the API serves them, but the
 * product has no screen that would use them, and an interval nothing produces
 * is an interval nothing tests.
 */
export type SeriesInterval = "day" | "hour";
