<?php

/**
 * Standalone check (no PHPUnit in this repo): `php backend/tests/AccountPreferencesTest.php`.
 * Exits non-zero on failure.
 *
 * Players may set only allowlisted preferences, and they survive the account's storage round trip.
 */

declare(strict_types=1);

require __DIR__ . '/../../vendor/autoload.php';

use App\AccountPreferences;
use App\PlayerAccount;

$failures = 0;

function check(bool $ok, string $label): void
{
    global $failures;
    echo ($ok ? 'PASS ' : 'FAIL ') . $label . "\n";
    if (!$ok) {
        $failures++;
    }
}

check(AccountPreferences::isValid('abilityTooltipComplexity', 'minimal'), 'accepts an allowed value');
check(AccountPreferences::isValid('abilityTooltipComplexity', 'veryLow'), 'accepts very low');
check(!AccountPreferences::isValid('abilityTooltipComplexity', 'extreme'), 'rejects an unknown value');
check(!AccountPreferences::isValid('abilityTooltipComplexity', 1), 'rejects a non-string value');
check(!AccountPreferences::isValid('isAdmin', 'high'), 'rejects an unknown key');

$account = new PlayerAccount(7, 'Pat', 'hash', PlayerAccount::ROLE_USER, 0, 0, 0, 0);
check((array) $account->toArray()['preferences'] === [], 'starts with no preferences');
$account->setPreference('abilityTooltipComplexity', 'high');
$account->setPreference('abilityTooltipComplexity', 'bogus');
$account->setPreference('role', 'admin');
check($account->getPreferences() === ['abilityTooltipComplexity' => 'high'], 'keeps only valid sets');

$stored = json_decode((string) json_encode($account->toStorageArray()), true);
$restored = PlayerAccount::fromArray($stored);
check($restored->getPreferences() === ['abilityTooltipComplexity' => 'high'], 'survives the storage round trip');

$stored['preferences'] = ['abilityTooltipComplexity' => 'nope', 'other' => 'x'];
check(PlayerAccount::fromArray($stored)->getPreferences() === [], 'drops invalid stored entries');

exit($failures === 0 ? 0 : 1);
