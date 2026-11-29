<?php

namespace AnyE2E\Laravel\Tests;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

abstract class DatabaseTestCase extends TestCase
{
    /** Configures the token, the fixture models and the user model. */
    protected function defineEnvironment($app)
    {
        parent::defineEnvironment($app);
        $app['config']->set('app.key', 'base64:'.base64_encode(str_repeat('k', 32)));
        $app['config']->set('anye2e.token', 'secret');
        $app['config']->set('anye2e.models_namespace', 'AnyE2E\\Laravel\\Tests\\Fixtures\\');
        $app['config']->set('anye2e.user_model', \AnyE2E\Laravel\Tests\Fixtures\User::class);
        $app['config']->set('auth.providers.users.model', \AnyE2E\Laravel\Tests\Fixtures\User::class);
    }

    /** Creates the tables of the fixture models. */
    protected function defineDatabaseMigrations()
    {
        Schema::create('benefits', function (Blueprint $t) {
            $t->id();
            $t->string('name');
            $t->integer('amount')->default(0);
            $t->timestamps();
        });
        Schema::create('notes', function (Blueprint $t) {
            $t->id();
            $t->string('title');
            $t->string('secret')->nullable();
            $t->timestamps();
        });
        Schema::create('users', function (Blueprint $t) {
            $t->id();
            $t->string('name')->nullable();
            $t->string('email')->nullable();
            $t->string('password')->nullable();
            $t->timestamps();
        });
    }
}
