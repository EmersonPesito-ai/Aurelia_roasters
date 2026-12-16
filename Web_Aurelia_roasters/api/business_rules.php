<?php

function is_text_length_valid(string $value, int $minLength, int $maxLength): bool
{
    if ($minLength < 0 || $maxLength < $minLength) {
        return false;
    }

    $length = mb_strlen($value, 'UTF-8');
    return $length >= $minLength && $length <= $maxLength;
}

function password_meets_requirements(string $password): bool
{
    return strlen($password) <= 72
        && preg_match('/\A(?=.{8,64}\z)(?=.*[^A-Za-z0-9\s])\S+\z/u', $password) === 1;
}

function parse_pickup_datetime(string $value, DateTimeImmutable $now): ?DateTimeImmutable
{
    $timeZone = new DateTimeZone('Asia/Manila');
    $pickupAt = DateTimeImmutable::createFromFormat('!Y-m-d\TH:i', $value, $timeZone);
    $dateErrors = DateTimeImmutable::getLastErrors();
    $today = $now->setTimezone($timeZone)->format('Y-m-d');

    if (
        !$pickupAt
        || ($dateErrors !== false && ($dateErrors['warning_count'] || $dateErrors['error_count']))
        || $pickupAt->format('Y-m-d\TH:i') !== $value
        || $pickupAt->format('Y-m-d') !== $today
        || !in_array($pickupAt->format('i'), ['00', '30'], true)
        || (int)$pickupAt->format('G') < 7
        || (int)$pickupAt->format('G') > 20
        || ((int)$pickupAt->format('G') === 20 && (int)$pickupAt->format('i') > 30)
        || $pickupAt <= $now->setTimezone($timeZone)
    ) {
        return null;
    }

    return $pickupAt;
}

function is_valid_loyalty_redemption(int $requested, int $balance, float $eligibleSubtotal): bool
{
    return $requested >= 0
        && $requested % 100 === 0
        && $requested <= $balance
        && $requested <= $eligibleSubtotal;
}

function loyalty_points_for_spend(float $eligibleSpend): int
{
    return (int)floor(max(0, $eligibleSpend) / 100);
}

function loyalty_transition_entries(string $oldStatus, string $newStatus, int $redeemed, int $earned): array
{
    if ($oldStatus === $newStatus) {
        return [];
    }

    $entries = [];
    if ($oldStatus !== 'Cancelled' && $newStatus === 'Cancelled' && $redeemed > 0) {
        $entries[] = ['reason' => 'refund', 'points_delta' => $redeemed];
    }
    if ($oldStatus === 'Cancelled' && $newStatus !== 'Cancelled' && $redeemed > 0) {
        $entries[] = ['reason' => 'redeemed', 'points_delta' => -$redeemed];
    }
    if ($newStatus === 'Completed' && $earned > 0) {
        $entries[] = ['reason' => 'earned', 'points_delta' => $earned];
    }

    return $entries;
}

function should_notify_restock_subscribers(int $oldStock, int $newStock): bool
{
    return $oldStock <= 0 && $newStock > 0;
}
