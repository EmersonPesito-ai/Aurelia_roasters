<?php
require_once __DIR__ . '/../api/business_rules.php';

$testsRun = 0;

function expect_true(bool $condition, string $message): void
{
    global $testsRun;
    $testsRun++;
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

expect_true(password_meets_requirements('coffee!123'), 'A compliant password should be accepted.');
expect_true(!password_meets_requirements('short!'), 'A password shorter than 8 characters should be rejected.');
expect_true(!password_meets_requirements('longenough1'), 'A password without a special character should be rejected.');
expect_true(!password_meets_requirements('spaces !123'), 'A password containing spaces should be rejected.');
expect_true(!password_meets_requirements(str_repeat('a', 65) . '!'), 'A password longer than 64 characters should be rejected.');
expect_true(!password_meets_requirements(str_repeat('☕', 25)), 'A password above the 72-byte hash limit should be rejected.');

expect_true(is_text_length_valid('Coffee', 1, 6), 'Text at both configured length boundaries should be accepted.');
expect_true(!is_text_length_valid('Coffee', 1, 5), 'Text beyond the configured maximum should be rejected.');
expect_true(is_text_length_valid('Café', 1, 4), 'Text limits should count UTF-8 characters, not bytes.');

$testNow = new DateTimeImmutable('2030-01-15 06:59:00', new DateTimeZone('Asia/Manila'));
expect_true(
    parse_pickup_datetime('2030-01-15T07:00', $testNow) instanceof DateTimeImmutable,
    'The opening-time pickup slot should be accepted.'
);
expect_true(
    parse_pickup_datetime('2030-01-15T20:30', $testNow) instanceof DateTimeImmutable,
    'The last pickup slot should be accepted.'
);
expect_true(parse_pickup_datetime('2030-01-15T20:31', $testNow) === null, 'Non-half-hour pickup times should be rejected.');
expect_true(parse_pickup_datetime('2030-01-15T06:30', $testNow) === null, 'Pickup before opening should be rejected.');
expect_true(parse_pickup_datetime('2030-01-15T21:00', $testNow) === null, 'Pickup at closing should be rejected.');
expect_true(parse_pickup_datetime('2030-01-16T07:00', $testNow) === null, 'Next-day pickup should be rejected.');
expect_true(parse_pickup_datetime('2030-01-15T07:00', new DateTimeImmutable('2030-01-15 07:15:00', new DateTimeZone('Asia/Manila'))) === null, 'Past pickup times should be rejected.');
expect_true(parse_pickup_datetime('not-a-time', $testNow) === null, 'Malformed pickup times should be rejected.');

expect_true(is_valid_loyalty_redemption(200, 300, 500.0), 'A valid loyalty redemption should be accepted.');
expect_true(!is_valid_loyalty_redemption(150, 300, 500.0), 'Non-100-point loyalty redemptions should be rejected.');
expect_true(!is_valid_loyalty_redemption(400, 300, 500.0), 'Redemptions above the available balance should be rejected.');
expect_true(!is_valid_loyalty_redemption(600, 700, 500.0), 'Redemptions above the eligible subtotal should be rejected.');
expect_true(loyalty_points_for_spend(999.99) === 9, 'Points should be earned only for complete 100-peso units.');
expect_true(loyalty_points_for_spend(-1) === 0, 'Negative eligible spend should never earn points.');

expect_true(
    loyalty_transition_entries('Pending', 'Cancelled', 200, 9) === [['reason' => 'refund', 'points_delta' => 200]],
    'Cancellation should refund redeemed points only.'
);
expect_true(
    loyalty_transition_entries('Cancelled', 'Brewing & Roasting', 200, 9) === [['reason' => 'redeemed', 'points_delta' => -200]],
    'Reactivation should re-debit previously refunded points.'
);
expect_true(
    loyalty_transition_entries('Brewing & Roasting', 'Completed', 0, 9) === [['reason' => 'earned', 'points_delta' => 9]],
    'Completion should award earned points once.'
);
expect_true(
    loyalty_transition_entries('Cancelled', 'Completed', 200, 9) === [
        ['reason' => 'redeemed', 'points_delta' => -200],
        ['reason' => 'earned', 'points_delta' => 9],
    ],
    'Completing a cancelled order should re-debit refunds and award eligible points.'
);
expect_true(loyalty_transition_entries('Completed', 'Completed', 0, 9) === [], 'Repeated status updates should not award points again.');

expect_true(should_notify_restock_subscribers(0, 1), 'Restocking an empty product should notify subscribers.');
expect_true(!should_notify_restock_subscribers(1, 10), 'Increasing stock above zero should not send a restock notification.');
expect_true(!should_notify_restock_subscribers(0, 0), 'A stock update that remains empty should not notify subscribers.');

echo "Passed {$testsRun} business-rule regression checks." . PHP_EOL;
