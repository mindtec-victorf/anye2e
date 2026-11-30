<?php

namespace AnyE2E\Laravel\Tests\Fixtures;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Benefit extends Model
{
    use HasFactory;

    protected $guarded = [];

    protected $casts = ['amount' => 'integer'];

    /** Returns the factory of the model. */
    protected static function newFactory()
    {
        return BenefitFactory::new();
    }
}
