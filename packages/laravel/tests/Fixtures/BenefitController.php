<?php

namespace AnyE2E\Laravel\Tests\Fixtures;

class BenefitController
{
    /** Lists benefits. */
    public function index()
    {
        return 'benefits';
    }

    /** Shows the edit form of a benefit. */
    public function edit($id)
    {
        return "edit {$id}";
    }
}
