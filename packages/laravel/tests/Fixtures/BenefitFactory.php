<?php

namespace AnyE2E\Laravel\Tests\Fixtures;

use Illuminate\Database\Eloquent\Factories\Factory;

class BenefitFactory extends Factory
{
    protected $model = Benefit::class;

    /** Defines the default attributes of a benefit. */
    public function definition()
    {
        return ['name' => 'from factory', 'amount' => 10];
    }
}
