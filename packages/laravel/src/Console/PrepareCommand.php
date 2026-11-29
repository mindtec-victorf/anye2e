<?php

namespace AnyE2E\Laravel\Console;

use AnyE2E\Laravel\AnyE2EServiceProvider;
use Illuminate\Console\Command;

class PrepareCommand extends Command
{
    protected $signature = 'anye2e:prepare';

    protected $description = 'Rebuild the test database for an AnyE2E run';

    /** Rebuilds the database with migrations and the configured seeder, only in test environments. */
    public function handle()
    {
        if (! $this->laravel->environment($this->laravel['config']->get('anye2e.enabled_environments', []))) {
            $this->error('anye2e:prepare only runs in '.implode(', ', $this->laravel['config']->get('anye2e.enabled_environments', [])).' environments.');

            return 1;
        }

        $this->call('migrate:fresh', ['--force' => true]);
        if ($seeder = $this->laravel['config']->get('anye2e.seeder')) {
            $this->call('db:seed', ['--class' => $seeder, '--force' => true]);
        }

        return 0;
    }
}
