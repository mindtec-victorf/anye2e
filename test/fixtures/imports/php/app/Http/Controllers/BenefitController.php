<?php

namespace App\Http\Controllers;

use App\Services\{GracePeriod, Calculator as Calc};
use App\Models\Benefit;
use Illuminate\Http\Request;
use Lib\Outside;

class BenefitController extends Controller
{
    public function index(Request $request)
    {
        $total = Calc::sum(Benefit::all());
        \App\Support\Helper::log('view("not.a.view")');
        return view('benefits.index', compact('total'));
    }
}
